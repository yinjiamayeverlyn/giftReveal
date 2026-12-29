/**
 * Who can use the page, and where packet opens are counted.
 * If you change the names, change them in database.rules.json too and publish the rules again.
 */
export const databaseUrl = 'https://giftreveal1234-default-rtdb.asia-southeast1.firebasedatabase.app';

export const users = [
  'Tester',
  'Liew Mun Hin',
  'Teng Siek Chun',
  'Everlyn Yin Jia May',
  'Choong Wei Jun',
  'Ong Xue Hui',
  'Wil Ee Gin Hao',
  'Thaddeus Tay Tze',
  'Laurence Lau Jun Wen',
  'Too Yong Kang',
] as const;

export type User = (typeof users)[number];

/** Active whenever the page loads. */
export const defaultUser: User = 'Tester';
