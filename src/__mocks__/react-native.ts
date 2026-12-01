export const Platform = {
  OS: 'android',
  select: <T>(obj: { android?: T; default?: T }) => obj.android ?? obj.default,
};
