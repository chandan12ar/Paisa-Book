import {
  formatINR,
  formatINRCompact,
  groupIndian,
  parseAmountToPaise,
  rupeesToPaise,
  spokenINR,
} from '../../src/core/money';

describe('money', () => {
  test('parses amounts in many shapes', () => {
    expect(parseAmountToPaise('Rs. 1,499.50')).toBe(149950);
    expect(parseAmountToPaise('INR 20')).toBe(2000);
    expect(parseAmountToPaise('₹ 1,23,456.5')).toBe(12345650);
    expect(parseAmountToPaise('1499')).toBe(149900);
    expect(parseAmountToPaise('-250')).toBe(-25000);
    expect(parseAmountToPaise('rs.99.05')).toBe(9905);
    expect(parseAmountToPaise('abc')).toBeNull();
    expect(parseAmountToPaise('')).toBeNull();
    expect(parseAmountToPaise('1.234')).toBeNull();
  });

  test('rounds legacy rupee floats to paise', () => {
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(1.005)).toBe(101);
    expect(rupeesToPaise(-12.345)).toBe(-1235);
    expect(rupeesToPaise(1499)).toBe(149900);
  });

  test('groups digits the Indian way', () => {
    expect(groupIndian('1')).toBe('1');
    expect(groupIndian('999')).toBe('999');
    expect(groupIndian('1000')).toBe('1,000');
    expect(groupIndian('123456')).toBe('1,23,456');
    expect(groupIndian('12345678')).toBe('1,23,45,678');
  });

  test('formats INR', () => {
    expect(formatINR(12345650)).toBe('₹1,23,456.50');
    expect(formatINR(149900)).toBe('₹1,499');
    expect(formatINR(149900, { alwaysPaise: true })).toBe('₹1,499.00');
    expect(formatINR(-5005)).toBe('−₹50.05');
    expect(formatINR(500, { signed: true })).toBe('+₹5');
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(12300, { symbol: false })).toBe('123');
  });

  test('formats compact lakhs and crores', () => {
    expect(formatINRCompact(95000)).toBe('₹950');
    expect(formatINRCompact(1250000)).toBe('₹12.5K');
    expect(formatINRCompact(12000000)).toBe('₹1.2L');
    expect(formatINRCompact(3400000000)).toBe('₹3.4Cr');
    expect(formatINRCompact(-12000000)).toBe('−₹1.2L');
  });

  test('speaks amounts for VoiceOver', () => {
    expect(spokenINR(149950)).toBe('1,499 rupees 50 paise');
    expect(spokenINR(100)).toBe('1 rupees');
    expect(spokenINR(-200)).toBe('minus 2 rupees');
  });
});
