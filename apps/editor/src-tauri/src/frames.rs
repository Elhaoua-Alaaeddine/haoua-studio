//! The binary reply of `read_project`: the snapshot count, then each snapshot as a
//! little-endian u32 length and its bytes; the same for updates; then the notes as UTF-8
//! JSON. Mirrored by apps/editor/src/project/frames.ts.

use haoua_store::ProjectContents;

pub fn encode_project_contents(contents: &ProjectContents) -> Vec<u8> {
    let mut bytes = Vec::new();
    for list in [&contents.snapshots, &contents.updates] {
        bytes.extend_from_slice(&(list.len() as u32).to_le_bytes());
        for item in list {
            bytes.extend_from_slice(&(item.len() as u32).to_le_bytes());
            bytes.extend_from_slice(item);
        }
    }
    let notes = serde_json::to_vec(&contents.notes).unwrap_or_else(|_| b"[]".to_vec());
    bytes.extend_from_slice(&notes);
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same bytes the TypeScript decoder's test expects.
    #[test]
    fn matches_the_shared_test_vector() {
        let contents = ProjectContents {
            snapshots: vec![vec![1, 2, 3]],
            updates: vec![vec![9]],
            notes: vec![],
        };
        assert_eq!(
            encode_project_contents(&contents),
            vec![
                1, 0, 0, 0, 3, 0, 0, 0, 1, 2, 3, 1, 0, 0, 0, 1, 0, 0, 0, 9, b'[', b']'
            ]
        );
    }
}
