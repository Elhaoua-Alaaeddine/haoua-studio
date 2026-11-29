//! Reads a Word document (.docx) as plain data for the script importer (stage K, ADR 0017):
//! paragraphs and tables in order, each paragraph with its style, list numbering and
//! formatted runs. Formatting is resolved the way Word shows it, from the document defaults,
//! the paragraph style, the character style and the run's own properties. What the content
//! means is the editor's business, not this crate's.

use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek};
use std::path::Path;

mod template;

use haoua_xml::{Node, XmlError, parse, read_part, relationships};
use serde::{Deserialize, Serialize};
use zip::ZipArchive;

pub use template::{GUIDE_CAPTION, GuidePage, guide_page, write_script_template};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Block {
    Paragraph(Paragraph),
    Table(Table),
}

/// Rows of cells; each cell holds its own blocks, nested tables included.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Table {
    /// Word's table title (Table Properties › Alt Text), when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    pub rows: Vec<Vec<Vec<Block>>>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Paragraph {
    /// The paragraph style's name as Word shows it ("Heading 2", "List Paragraph").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    /// 1 to 9 for a heading (by style or outline level).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heading: Option<u8>,
    /// Word's own bullet or numbering, from the paragraph or its style.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub list: Option<ListMark>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub right_to_left: bool,
    pub runs: Vec<Run>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListMark {
    /// 0 for the outermost level.
    pub level: u32,
    /// False for bullets.
    pub numbered: bool,
}

/// A stretch of text with one formatting. Line breaks are `\n`, tabs `\t`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub text: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub bold: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub italic: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub underline: bool,
    /// `#RRGGBB`; none for Word's automatic colour.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// Word's highlighter colour by name ("yellow", "green").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub highlight: Option<String>,
    /// Phase 5: the address the words link to, from a hyperlink or a HYPERLINK field.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
}

fn is_false(value: &bool) -> bool {
    !value
}

#[derive(Debug, thiserror::Error)]
pub enum DocxError {
    #[error("The file could not be read. {}", haoua_errors::io_reason(.0))]
    Io(#[from] std::io::Error),
    #[error(
        "This file is not a Word document (.docx). If it is an older .doc file, open it in Word and save it as .docx first."
    )]
    NotDocument,
    #[error(
        "Part of the document could not be read. Open it in Word, save it again, then import it again."
    )]
    Damaged(String),
}

impl From<zip::result::ZipError> for DocxError {
    fn from(error: zip::result::ZipError) -> Self {
        match error {
            zip::result::ZipError::Io(io) => DocxError::Io(io),
            _ => DocxError::NotDocument,
        }
    }
}

impl From<XmlError> for DocxError {
    fn from(error: XmlError) -> Self {
        DocxError::Damaged(error.0)
    }
}

pub fn read_document(path: &Path) -> Result<Document, DocxError> {
    read_from(File::open(path)?)
}

/// The same as [`read_document`], from any seekable source.
pub fn read_from<R: Read + Seek>(source: R) -> Result<Document, DocxError> {
    let mut zip = ZipArchive::new(source)?;
    // The package's relationships say where the document is (usually word/document.xml).
    let main = read_part(&mut zip, "_rels/.rels")
        .ok()
        .and_then(|xml| parse(&xml).ok())
        .and_then(|rels| {
            relationships(&rels, "")
                .into_iter()
                .find(|(kind, _)| kind.ends_with("/officeDocument"))
                .map(|(_, target)| target)
        })
        .unwrap_or_else(|| "word/document.xml".into());
    if zip.index_for_name(&main).is_none() {
        return Err(DocxError::NotDocument);
    }
    let (folder, file) = main.rsplit_once('/').unwrap_or(("", &main));
    let rels_path = if folder.is_empty() {
        format!("_rels/{file}.rels")
    } else {
        format!("{folder}/_rels/{file}.rels")
    };
    let rels = match read_part(&mut zip, &rels_path) {
        Ok(xml) => Some(parse(&xml)?),
        Err(_) => None,
    };
    let parts: Vec<(String, String)> = rels
        .as_ref()
        .map(|rels| relationships(rels, folder))
        .unwrap_or_default();
    // Hyperlinks' addresses by relationship ID, as written: external, so never resolved.
    let links: HashMap<String, String> = rels
        .as_ref()
        .map(|rels| {
            rels.children_named("Relationship")
                .filter(|r| r.attr("Type").is_some_and(|t| t.ends_with("/hyperlink")))
                .filter_map(|r| Some((r.attr("Id")?.to_string(), r.attr("Target")?.to_string())))
                .collect()
        })
        .unwrap_or_default();
    let part = |suffix: &str| {
        parts
            .iter()
            .find(|(kind, _)| kind.ends_with(suffix))
            .map(|(_, target)| target.clone())
    };
    let styles = match part("/styles") {
        Some(path) => Styles::read(&parse(&read_part(&mut zip, &path)?)?),
        None => Styles::default(),
    };
    let numbering = match part("/numbering") {
        Some(path) => Numbering::read(&parse(&read_part(&mut zip, &path)?)?),
        None => Numbering::default(),
    };
    let document = parse(&read_part(&mut zip, &main)?)?;
    let body = document
        .children_named("body")
        .next()
        .ok_or_else(|| DocxError::Damaged("the document has no body".into()))?;
    let reader = Reader {
        styles: &styles,
        numbering: &numbering,
        links: &links,
    };
    Ok(Document {
        blocks: reader.blocks(body),
    })
}

// Formatting ----------------------------------------------------------------------------------

/// Run properties as a style or a run sets them; `None` means "not set here".
#[derive(Debug, Clone, Default)]
struct RunProps {
    bold: Option<bool>,
    bold_complex: Option<bool>,
    italic: Option<bool>,
    italic_complex: Option<bool>,
    underline: Option<bool>,
    color: Option<Option<String>>,
    highlight: Option<Option<String>>,
    right_to_left: Option<bool>,
}

impl RunProps {
    fn read(rpr: Option<&Node>) -> RunProps {
        let Some(rpr) = rpr else {
            return RunProps::default();
        };
        let toggle = |name: &str| rpr.children_named(name).next().map(on);
        RunProps {
            bold: toggle("b"),
            bold_complex: toggle("bCs"),
            italic: toggle("i"),
            italic_complex: toggle("iCs"),
            underline: rpr
                .children_named("u")
                .next()
                .map(|u| !matches!(u.attr("w:val"), Some("none") | Some("0") | Some("false"))),
            color: rpr.children_named("color").next().map(|color| {
                color
                    .attr("w:val")
                    .filter(|value| {
                        value.len() == 6 && value.chars().all(|c| c.is_ascii_hexdigit())
                    })
                    .map(|value| format!("#{}", value.to_ascii_uppercase()))
            }),
            highlight: rpr
                .children_named("highlight")
                .next()
                .map(|h| h.attr("w:val").filter(|v| *v != "none").map(String::from)),
            right_to_left: toggle("rtl"),
        }
    }

    /// `self` with `over` on top: what `over` sets wins.
    fn then(&self, over: &RunProps) -> RunProps {
        RunProps {
            bold: over.bold.or(self.bold),
            bold_complex: over.bold_complex.or(self.bold_complex),
            italic: over.italic.or(self.italic),
            italic_complex: over.italic_complex.or(self.italic_complex),
            underline: over.underline.or(self.underline),
            color: over.color.clone().or_else(|| self.color.clone()),
            highlight: over.highlight.clone().or_else(|| self.highlight.clone()),
            right_to_left: over.right_to_left.or(self.right_to_left),
        }
    }

    /// Right-to-left runs (Arabic) show Word's complex-script bold and italic.
    fn run(&self, text: String) -> Run {
        let rtl = self.right_to_left == Some(true);
        let pick = |plain: Option<bool>, complex: Option<bool>| {
            if rtl {
                complex.or(plain).unwrap_or(false)
            } else {
                plain.unwrap_or(false)
            }
        };
        Run {
            text,
            bold: pick(self.bold, self.bold_complex),
            italic: pick(self.italic, self.italic_complex),
            underline: self.underline.unwrap_or(false),
            color: self.color.clone().flatten(),
            highlight: self.highlight.clone().flatten(),
            link: None,
        }
    }
}

/// `<w:b/>` and `<w:b w:val="1"/>` are on; `w:val="0"` or `"false"` is off.
fn on(node: &Node) -> bool {
    !matches!(node.attr("w:val"), Some("0") | Some("false") | Some("off"))
}

#[derive(Debug, Clone, Default)]
struct Style {
    name: Option<String>,
    based_on: Option<String>,
    run: RunProps,
    numbering: Option<(String, u32)>,
    outline: Option<u8>,
}

#[derive(Debug, Default)]
struct Styles {
    by_id: HashMap<String, Style>,
    default_paragraph: Option<String>,
    defaults: RunProps,
}

impl Styles {
    fn read(root: &Node) -> Styles {
        let defaults = root
            .children_named("docDefaults")
            .flat_map(|d| d.children_named("rPrDefault"))
            .flat_map(|d| d.children_named("rPr"))
            .next();
        let mut styles = Styles {
            defaults: RunProps::read(defaults),
            ..Styles::default()
        };
        for style in root.children_named("style") {
            let Some(id) = style.attr("w:styleId") else {
                continue;
            };
            let ppr = style.children_named("pPr").next();
            if style.attr("w:type") == Some("paragraph")
                && style
                    .attr("w:default")
                    .is_some_and(|v| v == "1" || v == "true")
            {
                styles.default_paragraph = Some(id.into());
            }
            styles.by_id.insert(
                id.into(),
                Style {
                    name: child_val(style, "name").map(String::from),
                    based_on: child_val(style, "basedOn").map(String::from),
                    run: RunProps::read(style.children_named("rPr").next()),
                    numbering: ppr.and_then(numbering_of),
                    outline: ppr
                        .and_then(|p| child_val(p, "outlineLvl"))
                        .and_then(|v| v.parse::<u8>().ok()),
                },
            );
        }
        styles
    }

    /// A style and the styles it is based on, nearest first. Stops on a loop.
    fn chain(&self, id: Option<&str>) -> Vec<&Style> {
        let mut out = Vec::new();
        let mut next = id.map(String::from);
        while let Some(id) = next {
            let Some(style) = self.by_id.get(&id) else {
                break;
            };
            if out.len() > 20 {
                break;
            }
            out.push(style);
            next = style.based_on.clone();
        }
        out
    }

    fn run_props(&self, id: Option<&str>) -> RunProps {
        self.chain(id)
            .iter()
            .rev()
            .fold(RunProps::default(), |acc, style| acc.then(&style.run))
    }
}

fn child_val<'a>(node: &'a Node, name: &'a str) -> Option<&'a str> {
    node.children_named(name)
        .next()
        .and_then(|child| child.attr("w:val"))
}

/// `(numId, level)` from a `w:pPr`, when it has numbering.
fn numbering_of(ppr: &Node) -> Option<(String, u32)> {
    let num = ppr.children_named("numPr").next()?;
    let id = child_val(num, "numId")?;
    let level = child_val(num, "ilvl")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    Some((id.into(), level))
}

/// Each list's number format per level: `bullet`, `decimal`, `lowerLetter`, ….
#[derive(Debug, Default)]
struct Numbering {
    formats: HashMap<String, HashMap<u32, String>>,
}

impl Numbering {
    fn read(root: &Node) -> Numbering {
        let abstracts: HashMap<&str, HashMap<u32, String>> = root
            .children_named("abstractNum")
            .filter_map(|a| Some((a.attr("w:abstractNumId")?, level_formats(a))))
            .collect();
        let mut formats = HashMap::new();
        for num in root.children_named("num") {
            let Some(id) = num.attr("w:numId") else {
                continue;
            };
            let mut list = child_val(num, "abstractNumId")
                .and_then(|a| abstracts.get(a))
                .cloned()
                .unwrap_or_default();
            // A list can override a level's format.
            for overridden in num.children_named("lvlOverride") {
                list.extend(level_formats(overridden));
            }
            formats.insert(id.to_string(), list);
        }
        Numbering { formats }
    }

    fn mark(&self, id: &str, level: u32) -> Option<ListMark> {
        // numId 0 means "no numbering", even when the style has some.
        if id == "0" {
            return None;
        }
        let format = self
            .formats
            .get(id)
            .and_then(|levels| levels.get(&level))
            .map(String::as_str)
            .unwrap_or("decimal");
        (format != "none").then(|| ListMark {
            level,
            numbered: format != "bullet",
        })
    }
}

// Content -------------------------------------------------------------------------------------

struct Reader<'a> {
    styles: &'a Styles,
    numbering: &'a Numbering,
    links: &'a HashMap<String, String>,
}

impl Reader<'_> {
    /// Paragraphs and tables in order. Content controls and custom XML are looked through.
    fn blocks(&self, parent: &Node) -> Vec<Block> {
        let mut out = Vec::new();
        for node in parent.elements() {
            match node.name.as_str() {
                "p" => out.push(Block::Paragraph(self.paragraph(node))),
                "tbl" => out.push(Block::Table(self.table(node))),
                "sdt" => {
                    for content in node.children_named("sdtContent") {
                        out.extend(self.blocks(content));
                    }
                }
                "customXml" => out.extend(self.blocks(node)),
                _ => {}
            }
        }
        out
    }

    fn table(&self, table: &Node) -> Table {
        let mut rows = Vec::new();
        for row in rows_of(table) {
            rows.push(cells_of(row).map(|cell| self.blocks(cell)).collect());
        }
        let caption = table
            .children_named("tblPr")
            .next()
            .and_then(|tblpr| child_val(tblpr, "tblCaption"))
            .map(String::from);
        Table { caption, rows }
    }

    fn paragraph(&self, p: &Node) -> Paragraph {
        let ppr = p.children_named("pPr").next();
        let style_id = ppr
            .and_then(|ppr| child_val(ppr, "pStyle"))
            .map(String::from)
            .or_else(|| self.styles.default_paragraph.clone());
        let chain = self.styles.chain(style_id.as_deref());
        let numbering = ppr
            .and_then(numbering_of)
            .or_else(|| chain.iter().find_map(|style| style.numbering.clone()));
        let name = chain.first().and_then(|style| style.name.clone());
        let outline = ppr
            .and_then(|ppr| child_val(ppr, "outlineLvl"))
            .and_then(|v| v.parse::<u8>().ok())
            .or_else(|| chain.iter().find_map(|style| style.outline));
        let heading = name
            .as_deref()
            .and_then(|n| {
                n.to_ascii_lowercase()
                    .strip_prefix("heading ")?
                    .parse::<u8>()
                    .ok()
            })
            .or(outline.filter(|level| *level < 9).map(|level| level + 1));
        let base = self
            .styles
            .defaults
            .then(&self.styles.run_props(style_id.as_deref()));
        let mut runs: Vec<Run> = Vec::new();
        self.collect_runs(p, &base, None, &mut runs);
        Paragraph {
            style: name,
            heading,
            list: numbering.and_then(|(id, level)| self.numbering.mark(&id, level)),
            right_to_left: ppr
                .and_then(|ppr| ppr.children_named("bidi").next())
                .is_some_and(on),
            runs: merge(runs),
        }
    }

    /// Runs anywhere in the paragraph (links, fields, tracked insertions), but not deleted
    /// text or the paragraph's own properties. Runs inside a hyperlink to an address, or a
    /// simple HYPERLINK field, carry the address; links within the document are left out.
    fn collect_runs(&self, node: &Node, base: &RunProps, link: Option<&str>, out: &mut Vec<Run>) {
        for child in node.elements() {
            match child.name.as_str() {
                "pPr" | "del" | "moveFrom" | "rPr" => {}
                "r" => {
                    let rpr = child.children_named("rPr").next();
                    let style = rpr.and_then(|r| child_val(r, "rStyle"));
                    let props = base
                        .then(&self.styles.run_props(style))
                        .then(&RunProps::read(rpr));
                    let text = run_text(child);
                    if !text.is_empty() {
                        let mut run = props.run(text);
                        run.link = link.map(String::from);
                        out.push(run);
                    }
                }
                "hyperlink" => {
                    let target = child
                        .attr_local("id")
                        .and_then(|id| self.links.get(id))
                        .map(String::as_str);
                    self.collect_runs(child, base, target.or(link), out);
                }
                "fldSimple" => {
                    let target = child.attr_local("instr").and_then(hyperlink_field);
                    self.collect_runs(child, base, target.as_deref().or(link), out);
                }
                _ => self.collect_runs(child, base, link, out),
            }
        }
    }
}

/// A table's rows, looking through content controls and custom XML around them.
fn rows_of(table: &Node) -> Vec<&Node> {
    let mut rows = Vec::new();
    for child in table.elements() {
        match child.name.as_str() {
            "tr" => rows.push(child),
            "sdt" => {
                for content in child.children_named("sdtContent") {
                    rows.extend(rows_of(content));
                }
            }
            "customXml" => rows.extend(rows_of(child)),
            _ => {}
        }
    }
    rows
}

fn cells_of(row: &Node) -> impl Iterator<Item = &Node> {
    row.elements().flat_map(|child| match child.name.as_str() {
        "tc" => vec![child],
        "sdt" => child
            .children_named("sdtContent")
            .flat_map(|c| c.children_named("tc"))
            .collect(),
        _ => Vec::new(),
    })
}

fn run_text(run: &Node) -> String {
    let mut text = String::new();
    for child in run.elements() {
        match child.name.as_str() {
            "t" => text.push_str(&child.text()),
            "tab" | "ptab" => text.push('\t'),
            "br" | "cr" => {
                // A page or column break inside a paragraph still separates lines.
                text.push('\n');
            }
            "noBreakHyphen" => text.push('-'),
            _ => {}
        }
    }
    text
}

/// The address in a field's instruction, `HYPERLINK "https://…"`; none for other fields or
/// a link within the document (`\\l`).
fn hyperlink_field(instr: &str) -> Option<String> {
    let rest = instr.trim().strip_prefix("HYPERLINK")?.trim();
    if rest.starts_with("\\l") {
        return None;
    }
    let start = rest.find('"')? + 1;
    let end = start + rest[start..].find('"')?;
    Some(rest[start..end].to_string())
}

/// Neighbouring runs with the same formatting become one.
fn merge(runs: Vec<Run>) -> Vec<Run> {
    let mut out: Vec<Run> = Vec::new();
    for run in runs {
        match out.last_mut() {
            Some(last)
                if last.bold == run.bold
                    && last.italic == run.italic
                    && last.underline == run.underline
                    && last.color == run.color
                    && last.highlight == run.highlight
                    && last.link == run.link =>
            {
                last.text.push_str(&run.text);
            }
            _ => out.push(run),
        }
    }
    out
}

/// Each `w:lvl` under `node`: its level and number format.
fn level_formats(node: &Node) -> HashMap<u32, String> {
    node.children_named("lvl")
        .filter_map(|lvl| {
            let level = lvl.attr("w:ilvl")?.parse().ok()?;
            Some((level, child_val(lvl, "numFmt").unwrap_or("decimal").into()))
        })
        .collect()
}
