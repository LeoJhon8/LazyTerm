#[derive(Default)]
pub(super) struct OutputDecoder {
    pending: Vec<u8>,
}

impl OutputDecoder {
    pub(super) fn push(&mut self, data: &[u8]) -> String {
        self.pending.extend_from_slice(data);
        let mut output = String::new();
        let mut consumed = 0;
        while consumed < self.pending.len() {
            match std::str::from_utf8(&self.pending[consumed..]) {
                Ok(text) => {
                    output.push_str(text);
                    consumed = self.pending.len();
                }
                Err(error) => {
                    let valid_end = consumed + error.valid_up_to();
                    output.push_str(&String::from_utf8_lossy(&self.pending[consumed..valid_end]));
                    consumed = valid_end;
                    match error.error_len() {
                        Some(len) => {
                            output.push('\u{fffd}');
                            consumed += len;
                        }
                        // Stream reads can split a UTF-8 character. Keep
                        // its trailing bytes (at most three) for the next packet.
                        None => break,
                    }
                }
            }
        }
        self.pending.drain(..consumed);
        output
    }

    pub(super) fn finish(&mut self) -> String {
        String::from_utf8_lossy(&std::mem::take(&mut self.pending)).into_owned()
    }
}
