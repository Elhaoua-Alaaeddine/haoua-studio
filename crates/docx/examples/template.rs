//! Writes the script template: `cargo run -p haoua-docx --example template -- out.dotx`.

fn main() {
    let Some(path) = std::env::args().nth(1) else {
        eprintln!("Usage: template <out.dotx>");
        std::process::exit(2);
    };
    if let Err(error) = haoua_docx::write_script_template(std::path::Path::new(&path)) {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
