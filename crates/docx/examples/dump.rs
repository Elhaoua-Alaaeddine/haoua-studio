//! Prints a Word document as the editor receives it: `cargo run -p haoua-docx --example dump -- file.docx`.

fn main() {
    let Some(path) = std::env::args().nth(1) else {
        eprintln!("Usage: dump <file.docx>");
        std::process::exit(2);
    };
    match haoua_docx::read_document(std::path::Path::new(&path)) {
        Ok(document) => println!(
            "{}",
            serde_json::to_string_pretty(&document).unwrap_or_default()
        ),
        Err(error) => {
            eprintln!("{error}");
            std::process::exit(1);
        }
    }
}
