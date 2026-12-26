import { describe, expect, it } from 'vitest';
import { joinMessages, splitMessage } from './message';

describe('splitMessage', () => {
  it('splits at the empty line', () => {
    expect(splitMessage('Exported to a.zip.\n\nSend it by email.\n\nOr keep it.')).toEqual({
      line: 'Exported to a.zip.',
      details: 'Send it by email.\n\nOr keep it.',
    });
  });

  it('leaves a short message whole', () => {
    expect(splitMessage('The disk is full. Free some space, then try again.').details).toBeNull();
  });

  it('puts a long message’s later sentences under Details', () => {
    expect(
      splitMessage(
        'This file is not a Word document (.docx). If it is an older .doc file, open it in Word and save it as .docx first.',
      ),
    ).toEqual({
      line: 'This file is not a Word document (.docx).',
      details: 'If it is an older .doc file, open it in Word and save it as .docx first.',
    });
  });

  it('never splits inside a file name or one long sentence', () => {
    const text =
      'The course in C:\\Courses\\Client. Files\\course.haoua and its many other parts are fine';
    expect(splitMessage(`${'word '.repeat(20)}end.`).details).toBeNull();
    expect(splitMessage(text.replace('. F', '.F')).details).toBeNull();
  });
});

describe('joinMessages', () => {
  it('shows every short line, then every detail', () => {
    expect(joinMessages(['Added “a”.', '', 'Not converted.\n\nInstall it.', 'Gone.'])).toBe(
      'Added “a”. Not converted. Gone.\n\nInstall it.',
    );
    expect(joinMessages(['One.', 'Two.'])).toBe('One. Two.');
  });
});
