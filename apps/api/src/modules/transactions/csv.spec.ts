import { csvField, csvRow, decimal } from './csv.js';

describe('csvField', () => {
  it('quotes every field and doubles inner quotes', () => {
    expect(csvField('Weekly bazar')).toBe('"Weekly bazar"');
    expect(csvField('Said "hi", left')).toBe('"Said ""hi"", left"');
    expect(csvField('two\nlines')).toBe('"two\nlines"');
    expect(csvField(null)).toBe('""');
    expect(csvField('বাজার')).toBe('"বাজার"');
  });

  it.each(['=1+1', '+8801700000000', '-5% discount', '@SUM(A1)', '\tcmd', '\rcmd'])(
    'neutralizes formula-looking text: %j',
    (text) => {
      expect(csvField(text)).toBe(`"'${text.replace(/"/g, '""')}"`);
    },
  );

  it('leaves text that merely contains those characters alone', () => {
    expect(csvField('a=b')).toBe('"a=b"');
    expect(csvField('Bill 5-6')).toBe('"Bill 5-6"');
  });

  it('neutralizes a formula even when it carries quotes', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });
});

describe('csvRow', () => {
  it('joins fields with commas', () => {
    expect(csvRow(['2026-12-01', 'expense', '1250.50', null])).toBe(
      '"2026-12-01","expense","1250.50",""',
    );
  });
});

describe('decimal', () => {
  it.each([
    [0n, '0.00'],
    [5n, '0.05'],
    [125050n, '1250.50'],
    [100000000000n, '1000000000.00'],
    [-305n, '-3.05'],
  ])('%s poisha → %s', (minor, text) => {
    expect(decimal(minor)).toBe(text);
  });
});
