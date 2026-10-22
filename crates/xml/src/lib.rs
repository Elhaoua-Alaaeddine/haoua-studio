//! A small XML tree and the Office package helpers that the Excel and Word readers share.
//! quick-xml reads the events; this keeps the whole part as a tree, which is simple and fast
//! enough for the parts we read (a few hundred kilobytes at most).

use std::io::{Read, Seek};

use quick_xml::events::{BytesStart, Event};
use quick_xml::{Reader, XmlVersion};
use zip::ZipArchive;

/// What went wrong, for the reader to put in its own words.
#[derive(Debug, thiserror::Error)]
#[error("{0}")]
pub struct XmlError(pub String);

impl From<quick_xml::Error> for XmlError {
    fn from(error: quick_xml::Error) -> Self {
        XmlError(error.to_string())
    }
}

/// One part of the package as text.
pub fn read_part<R: Read + Seek>(zip: &mut ZipArchive<R>, name: &str) -> Result<String, XmlError> {
    let mut file = zip
        .by_name(name)
        .map_err(|_| XmlError(format!("{name} is missing")))?;
    let mut text = String::new();
    file.read_to_string(&mut text)
        .map_err(|_| XmlError(format!("{name} is not UTF-8 text")))?;
    Ok(text)
}

/// A relationship target as a path in the package: `/xl/x.xml` is absolute, `x.xml` and
/// `../x.xml` are relative to `folder`.
pub fn resolve(folder: &str, target: &str) -> String {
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

/// A relationships part as (type, target) pairs, targets resolved against `folder`.
pub fn relationships(rels: &Node, folder: &str) -> Vec<(String, String)> {
    rels.children_named("Relationship")
        .filter_map(|r| Some((r.attr("Type")?.into(), resolve(folder, r.attr("Target")?))))
        .collect()
}

// A small tree of the XML --------------------------------------------------------------------

#[derive(Debug, Default)]
pub struct Node {
    /// Without its namespace prefix.
    pub name: String,
    /// Attribute names keep their prefix (`r:id`).
    pub attrs: Vec<(String, String)>,
    pub children: Vec<Child>,
}

#[derive(Debug)]
pub enum Child {
    Element(Node),
    Text(String),
}

impl Node {
    pub fn attr(&self, name: &str) -> Option<&str> {
        self.attrs
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }

    /// An attribute by its name without prefix (`id` finds `r:id`).
    pub fn attr_local(&self, name: &str) -> Option<&str> {
        self.attrs
            .iter()
            .find(|(key, _)| key.rsplit(':').next() == Some(name))
            .map(|(_, value)| value.as_str())
    }

    pub fn elements(&self) -> impl Iterator<Item = &Node> {
        self.children.iter().filter_map(|child| match child {
            Child::Element(node) => Some(node),
            Child::Text(_) => None,
        })
    }

    pub fn children_named<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a Node> {
        self.elements().filter(move |node| node.name == name)
    }

    pub fn descendants_named<'a>(
        &'a self,
        name: &'a str,
    ) -> Box<dyn Iterator<Item = &'a Node> + 'a> {
        Box::new(self.elements().flat_map(move |node| {
            let own = (node.name == name).then_some(node);
            own.into_iter().chain(node.descendants_named(name))
        }))
    }

    /// All the text inside, in order.
    pub fn text(&self) -> String {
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

/// The document element of a part, with its whole tree.
pub fn parse(xml: &str) -> Result<Node, XmlError> {
    let mut reader = Reader::from_str(xml);
    let mut stack = vec![Node::default()];
    let damaged = |what: &str| XmlError(what.to_string());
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

fn element(start: &BytesStart) -> Result<Node, XmlError> {
    let mut attrs = Vec::new();
    for attr in start.attributes() {
        let attr = attr.map_err(|e| XmlError(e.to_string()))?;
        let value = attr
            .normalized_value(XmlVersion::Implicit1_0)
            .map_err(|e| XmlError(e.to_string()))?;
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
