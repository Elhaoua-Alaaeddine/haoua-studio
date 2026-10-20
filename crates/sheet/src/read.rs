use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::Path;

use quick_xml::events::{BytesStart, Event};
use quick_xml::{Reader, XmlVersion};
use zip::ZipArchive;

use crate::colors::{from_argb, from_indexed, from_theme, hex};
use crate::{Cell, Column, Run, SheetError, Table};

/// Reads the sheet called `preferred`, or the first sheet when there is none of that name.
/// The first row gives the column headers; the rows after it are the table's rows, without
/// empty rows at the end. Each cell comes back as runs with the formatting Excel shows: a
/// run's own font, or the cell's font from styles.xml for text without one.
pub fn read_table(path: &Path, preferred: &str) -> Result<Table, SheetError> {
    let mut book = Book::open(path)?;
    let (name, sheet_path) = book.sheet(preferred)?;
    let parts = book.parts()?;
    let scheme = match &parts.theme {
        Some(path) => theme_colors(&parse(&book.part(path)?)?),
        None => Vec::new(),
    };
    let strings = match &parts.shared_strings {
        Some(path) => shared_strings(&parse(&book.part(path)?)?, &scheme),
        None => Vec::new(),
    };
    let styles = match &parts.styles {
        Some(path) => Styles::read(&parse(&book.part(path)?)?, &scheme),
        None => Styles::default(),
    };
    let sheet = parse(&book.part(&sheet_path)?)?;
    let mut grid = cells(&sheet, &strings, &styles, &scheme);
    while grid.last().is_some_and(|row| row.iter().all(Vec::is_empty)) {
        grid.pop();
    }
    let mut grid = grid.into_iter();
    let columns = grid
        .next()
        .unwrap_or_default()
        .iter()
        .map(|cell| Column {
            header: cell.iter().map(|run| run.text.as_str()).collect(),
            ..Column::default()
        })
        .collect();
    Ok(Table {
        sheet: name,
        columns,
        rows: grid.collect(),
    })
}

// The package ---------------------------------------------------------------------------------

struct Book {
    zip: ZipArchive<File>,
    workbook: String,
}

#[derive(Default)]
struct Parts {
    shared_strings: Option<String>,
    styles: Option<String>,
    theme: Option<String>,
}

impl Book {
    fn open(path: &Path) -> Result<Book, SheetError> {
        let mut zip = ZipArchive::new(File::open(path)?)?;
        // The package's own relationships say where the workbook is (usually xl/workbook.xml).
        let workbook = read_part(&mut zip, "_rels/.rels")
            .ok()
            .and_then(|xml| parse(&xml).ok())
            .and_then(|rels| {
                relationships(&rels, "")
                    .into_iter()
                    .find(|(kind, _)| kind.ends_with("/officeDocument"))
                    .map(|(_, target)| target)
            })
            .unwrap_or_else(|| "xl/workbook.xml".into());
        if zip.index_for_name(&workbook).is_none() {
            return Err(SheetError::NotWorkbook);
        }
        Ok(Book { zip, workbook })
    }

    fn part(&mut self, name: &str) -> Result<String, SheetError> {
        read_part(&mut self.zip, name)
    }

    fn workbook_relationships(&mut self) -> Result<HashMap<String, (String, String)>, SheetError> {
        let (folder, file) = self
            .workbook
            .rsplit_once('/')
            .unwrap_or(("", &self.workbook));
        let path = if folder.is_empty() {
            format!("_rels/{file}.rels")
        } else {
            format!("{folder}/_rels/{file}.rels")
        };
        let folder = folder.to_string();
        let rels = parse(&self.part(&path)?)?;
        Ok(rels
            .children_named("Relationship")
            .filter_map(|r| {
                let id = r.attr("Id")?;
                let kind = r.attr("Type")?;
                Some((
                    id.into(),
                    (kind.into(), resolve(&folder, r.attr("Target")?)),
                ))
            })
            .collect())
    }

    /// The sheet's name and path in the package.
    fn sheet(&mut self, preferred: &str) -> Result<(String, String), SheetError> {
        let workbook = parse(&self.part(&self.workbook.clone())?)?;
        let rels = self.workbook_relationships()?;
        let sheets: Vec<(String, String)> = workbook
            .descendants_named("sheet")
            .filter_map(|sheet| {
                let id = sheet.attr_local("id")?;
                let (_, target) = rels.get(id)?;
                Some((sheet.attr("name")?.to_string(), target.clone()))
            })
            .collect();
        sheets
            .iter()
            .find(|(name, _)| name == preferred)
            .or_else(|| sheets.first())
            .cloned()
            .ok_or_else(|| SheetError::NoSheet(preferred.into()))
    }

    fn parts(&mut self) -> Result<Parts, SheetError> {
        let mut parts = Parts::default();
        for (kind, target) in self.workbook_relationships()?.into_values() {
            if kind.ends_with("/sharedStrings") {
                parts.shared_strings = Some(target);
            } else if kind.ends_with("/styles") {
                parts.styles = Some(target);
            } else if kind.ends_with("/theme") {
                parts.theme = Some(target);
            }
        }
        Ok(parts)
    }
}

fn read_part(zip: &mut ZipArchive<File>, name: &str) -> Result<String, SheetError> {
    let mut file = zip
        .by_name(name)
        .map_err(|_| SheetError::Damaged(format!("{name} is missing")))?;
    let mut text = String::new();
    file.read_to_string(&mut text)
        .map_err(|_| SheetError::Damaged(format!("{name} is not UTF-8 text")))?;
    Ok(text)
}

/// A relationship target as a path in the package: `/xl/x.xml` is absolute, `x.xml` and
/// `../x.xml` are relative to `folder`.
fn resolve(folder: &str, target: &str) -> String {
    if let Some(absolute) = target.strip_prefix('/') {
        return absolute.into();
    }
    let mut parts: Vec<&str> = folder.split('/').filter(|p| !p.is_empty()).collect();
    for piece in target.split('/') {
        match piece {
            ".." => {
                parts.pop();
            }
            "." | "" => {}
            other => parts.push(other),
        }
    }
    parts.join("/")
}

fn relationships(rels: &Node, folder: &str) -> Vec<(String, String)> {
    rels.children_named("Relationship")
        .filter_map(|r| Some((r.attr("Type")?.into(), resolve(folder, r.attr("Target")?))))
        .collect()
}

// Fonts and colours ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default, PartialEq)]
struct Font {
    bold: bool,
    italic: bool,
    underline: bool,
    color: Option<u32>,
    name: Option<String>,
    size: Option<f64>,
}

impl Font {
    /// `<font>` in styles.xml or `<rPr>` in a run. A run's properties stand on their own:
    /// what they leave out is off, as Excel shows it.
    fn read(node: &Node, scheme: &[u32]) -> Font {
        let mut font = Font::default();
        for child in node.elements() {
            let on = || !matches!(child.attr("val"), Some("0" | "false"));
            match child.name.as_str() {
                "b" => font.bold = on(),
                "i" => font.italic = on(),
                "u" => font.underline = child.attr("val") != Some("none"),
                "color" => font.color = color(child, scheme),
                "rFont" | "name" => font.name = child.attr("val").map(String::from),
                "sz" => font.size = child.attr("val").and_then(|v| v.parse().ok()),
                _ => {}
            }
        }
        font
    }

    fn run(&self, text: String) -> Run {
        Run {
            text,
            bold: self.bold,
            italic: self.italic,
            underline: self.underline,
            color: self.color.map(hex),
            font: self.name.clone(),
            size: self.size,
        }
    }
}

/// None is Excel's automatic colour.
fn color(node: &Node, scheme: &[u32]) -> Option<u32> {
    if node.attr("auto").is_some_and(|v| v == "1" || v == "true") {
        return None;
    }
    if let Some(rgb) = node.attr("rgb") {
        return from_argb(rgb);
    }
    if let Some(theme) = node.attr("theme").and_then(|v| v.parse().ok()) {
        let tint = node
            .attr("tint")
            .and_then(|v| v.parse().ok())
            .unwrap_or(0.0);
        return from_theme(scheme, theme, tint);
    }
    node.attr("indexed")
        .and_then(|v| v.parse().ok())
        .and_then(from_indexed)
}

/// The workbook theme's colours in scheme order: dark 1, light 1, dark 2, light 2, accents,
/// hyperlink, followed hyperlink.
fn theme_colors(theme: &Node) -> Vec<u32> {
    let Some(scheme) = theme.descendants_named("clrScheme").next() else {
        return Vec::new();
    };
    scheme
        .elements()
        .map(|slot| {
            slot.elements()
                .next()
                .and_then(|value| match value.name.as_str() {
                    "srgbClr" => value.attr("val").and_then(from_argb),
                    "sysClr" => value.attr("lastClr").and_then(from_argb),
                    _ => None,
                })
                .unwrap_or(0)
        })
        .collect()
}

#[derive(Default)]
struct Styles {
    fonts: Vec<Font>,
    /// For each cell format (`s` on a cell), its font.
    cell_fonts: Vec<usize>,
}

impl Styles {
    fn read(styles: &Node, scheme: &[u32]) -> Styles {
        let fonts = styles
            .children_named("fonts")
            .flat_map(|fonts| fonts.children_named("font"))
            .map(|font| Font::read(font, scheme))
            .collect();
        let cell_fonts = styles
            .children_named("cellXfs")
            .flat_map(|xfs| xfs.children_named("xf"))
            .map(|xf| xf.attr("fontId").and_then(|v| v.parse().ok()).unwrap_or(0))
            .collect();
        Styles { fonts, cell_fonts }
    }

    fn cell_font(&self, style: usize) -> Font {
        let font = self.cell_fonts.get(style).copied().unwrap_or(0);
        self.fonts.get(font).cloned().unwrap_or_default()
    }
}

// Strings and cells ---------------------------------------------------------------------------

/// A string's pieces: text with its own run font, or none to use the cell's.
type Pieces = Vec<(Option<Font>, String)>;

fn shared_strings(sst: &Node, scheme: &[u32]) -> Vec<Pieces> {
    sst.children_named("si")
        .map(|si| string_pieces(si, scheme))
        .collect()
}

/// `<si>` or `<is>`: plain `<t>`, or runs `<r>` with optional `<rPr>`. Phonetic guides
/// (`<rPh>`) are not part of the text.
fn string_pieces(item: &Node, scheme: &[u32]) -> Pieces {
    let mut pieces = Vec::new();
    for child in item.elements() {
        match child.name.as_str() {
            "t" => pieces.push((None, unescape(&child.text()))),
            "r" => {
                let font = child
                    .children_named("rPr")
                    .next()
                    .map(|props| Font::read(props, scheme));
                let text: String = child.children_named("t").map(|t| t.text()).collect();
                pieces.push((font, unescape(&text)));
            }
            _ => {}
        }
    }
    pieces
}

/// Excel writes some characters as `_xHHHH_` (`_x000D_` for a carriage return); carriage
/// returns are dropped so a line break is always `\n`.
fn unescape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find("_x") {
        out.push_str(&rest[..at]);
        let code = rest.get(at + 2..at + 6);
        let closed = rest.get(at + 6..at + 7) == Some("_");
        match code.and_then(|c| u32::from_str_radix(c, 16).ok()) {
            Some(value)
                if closed && code.is_some_and(|c| c.chars().all(|ch| ch.is_ascii_hexdigit())) =>
            {
                if let Some(ch) = char::from_u32(value) {
                    out.push(ch);
                }
                rest = &rest[at + 7..];
            }
            _ => {
                out.push_str("_x");
                rest = &rest[at + 2..];
            }
        }
    }
    out.push_str(rest);
    out.replace('\r', "")
}

/// Every cell of the sheet, row by row from the first row; missing cells are empty.
fn cells(sheet: &Node, strings: &[Pieces], styles: &Styles, scheme: &[u32]) -> Vec<Vec<Cell>> {
    let mut grid: Vec<Vec<Cell>> = Vec::new();
    let Some(data) = sheet.children_named("sheetData").next() else {
        return grid;
    };
    let mut next_row = 0;
    for row in data.children_named("row") {
        let row_index = row
            .attr("r")
            .and_then(|r| r.parse::<usize>().ok())
            .map_or(next_row, |r| r.saturating_sub(1));
        next_row = row_index + 1;
        let mut next_col = 0;
        for c in row.children_named("c") {
            let (col, at_row) = c
                .attr("r")
                .and_then(cell_ref)
                .unwrap_or((next_col, row_index));
            next_col = col + 1;
            let font = styles.cell_font(c.attr("s").and_then(|s| s.parse().ok()).unwrap_or(0));
            let value = c.children_named("v").next().map(|v| v.text());
            let pieces: Pieces = match c.attr("t") {
                Some("s") => value
                    .and_then(|v| v.trim().parse::<usize>().ok())
                    .and_then(|i| strings.get(i).cloned())
                    .unwrap_or_default(),
                Some("inlineStr") => c
                    .children_named("is")
                    .next()
                    .map(|is| string_pieces(is, scheme))
                    .unwrap_or_default(),
                Some("b") => vec![(
                    None,
                    if value.as_deref() == Some("1") {
                        "TRUE"
                    } else {
                        "FALSE"
                    }
                    .into(),
                )],
                _ => value
                    .map(|v| vec![(None, unescape(&v))])
                    .unwrap_or_default(),
            };
            let cell = merge(
                pieces
                    .into_iter()
                    .filter(|(_, text)| !text.is_empty())
                    .map(|(own, text)| own.as_ref().unwrap_or(&font).run(text))
                    .collect(),
            );
            if grid.len() <= at_row {
                grid.resize(at_row + 1, Vec::new());
            }
            let cells = &mut grid[at_row];
            if cells.len() <= col {
                cells.resize(col + 1, Vec::new());
            }
            cells[col] = cell;
        }
    }
    let width = grid.iter().map(Vec::len).max().unwrap_or(0);
    for cells in &mut grid {
        cells.resize(width, Vec::new());
    }
    grid
}

/// `C5` as (column 2, row 4).
fn cell_ref(reference: &str) -> Option<(usize, usize)> {
    let letters: String = reference
        .chars()
        .take_while(char::is_ascii_alphabetic)
        .collect();
    let digits = &reference[letters.len()..];
    if letters.is_empty() || digits.is_empty() {
        return None;
    }
    let col = letters.chars().try_fold(0usize, |n, ch| {
        Some(n * 26 + (ch.to_ascii_uppercase() as usize - 64))
    })?;
    let row: usize = digits.parse().ok()?;
    Some((col.checked_sub(1)?, row.checked_sub(1)?))
}

/// Joins neighbouring runs with the same formatting.
fn merge(runs: Vec<Run>) -> Cell {
    let mut merged: Cell = Vec::new();
    for run in runs {
        match merged.last_mut() {
            Some(last)
                if Run {
                    text: String::new(),
                    ..last.clone()
                } == Run {
                    text: String::new(),
                    ..run.clone()
                } =>
            {
                last.text.push_str(&run.text);
            }
            _ => merged.push(run),
        }
    }
    merged
}

// A small tree of the XML --------------------------------------------------------------------

#[derive(Debug, Default)]
struct Node {
    /// Without its namespace prefix.
    name: String,
    /// Attribute names keep their prefix (`r:id`).
    attrs: Vec<(String, String)>,
    children: Vec<Child>,
}

#[derive(Debug)]
enum Child {
    Element(Node),
    Text(String),
}

impl Node {
    fn attr(&self, name: &str) -> Option<&str> {
        self.attrs
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }

    /// An attribute by its name without prefix (`id` finds `r:id`).
    fn attr_local(&self, name: &str) -> Option<&str> {
        self.attrs
            .iter()
            .find(|(key, _)| key.rsplit(':').next() == Some(name))
            .map(|(_, value)| value.as_str())
    }

    fn elements(&self) -> impl Iterator<Item = &Node> {
        self.children.iter().filter_map(|child| match child {
            Child::Element(node) => Some(node),
            Child::Text(_) => None,
        })
    }

    fn children_named<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a Node> {
        self.elements().filter(move |node| node.name == name)
    }

    fn descendants_named<'a>(&'a self, name: &'a str) -> Box<dyn Iterator<Item = &'a Node> + 'a> {
        Box::new(self.elements().flat_map(move |node| {
            let own = (node.name == name).then_some(node);
            own.into_iter().chain(node.descendants_named(name))
        }))
    }

    /// All the text inside, in order.
    fn text(&self) -> String {
        let mut out = String::new();
        for child in &self.children {
            match child {
                Child::Text(text) => out.push_str(text),
                Child::Element(node) => out.push_str(&node.text()),
            }
        }
        out
    }
}

fn parse(xml: &str) -> Result<Node, SheetError> {
    let mut reader = Reader::from_str(xml);
    let mut stack = vec![Node::default()];
    let damaged = |what: &str| SheetError::Damaged(what.to_string());
    loop {
        match reader.read_event()? {
            Event::Start(start) => stack.push(element(&start)?),
            Event::Empty(empty) => {
                let node = element(&empty)?;
                stack
                    .last_mut()
                    .ok_or_else(|| damaged("XML"))?
                    .children
                    .push(Child::Element(node));
            }
            Event::End(_) => {
                let node = stack.pop().ok_or_else(|| damaged("XML"))?;
                stack
                    .last_mut()
                    .ok_or_else(|| damaged("unbalanced XML"))?
                    .children
                    .push(Child::Element(node));
            }
            Event::Text(text) => push_text(&mut stack, &text.xml10_content()),
            Event::CData(data) => push_text(&mut stack, &data.xml10_content()),
            Event::GeneralRef(reference) => {
                let text = if reference.is_char_ref() {
                    reference
                        .resolve_char_ref()
                        .map_err(|e| damaged(&e.to_string()))?
                        .map(String::from)
                        .unwrap_or_default()
                } else {
                    match &*reference {
                        "amp" => "&",
                        "lt" => "<",
                        "gt" => ">",
                        "quot" => "\"",
                        "apos" => "'",
                        _ => "",
                    }
                    .to_string()
                };
                push_text(&mut stack, &text);
            }
            Event::Eof => break,
            _ => {}
        }
    }
    // Only the document element is left; whitespace around it doesn't count.
    let root = stack.pop().ok_or_else(|| damaged("XML"))?;
    if !stack.is_empty() {
        return Err(damaged("unbalanced XML"));
    }
    root.children
        .into_iter()
        .find_map(|child| match child {
            Child::Element(node) => Some(node),
            Child::Text(_) => None,
        })
        .ok_or_else(|| damaged("empty XML"))
}

fn element(start: &BytesStart) -> Result<Node, SheetError> {
    let mut attrs = Vec::new();
    for attr in start.attributes() {
        let attr = attr.map_err(|e| SheetError::Damaged(e.to_string()))?;
        let value = attr
            .normalized_value(XmlVersion::Implicit1_0)
            .map_err(|e| SheetError::Damaged(e.to_string()))?;
        attrs.push((attr.key.as_ref().to_string(), value.into_owned()));
    }
    Ok(Node {
        name: start.local_name().as_ref().to_string(),
        attrs,
        children: Vec::new(),
    })
}

fn push_text(stack: &mut [Node], text: &str) {
    let Some(node) = stack.last_mut() else {
        return;
    };
    match node.children.last_mut() {
        Some(Child::Text(last)) => last.push_str(text),
        _ => node.children.push(Child::Text(text.to_string())),
    }
}
