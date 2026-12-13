module.exports = function (api) {
  api.cache(true);
  const isProd = process.env.NODE_ENV === 'production';
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // Drizzle migrations are bundled .sql files.
      ['inline-import', { extensions: ['.sql'] }],
      // No console output in production builds (section 13.1: logs never leak data).
      ...(isProd ? [['transform-remove-console', { exclude: ['error'] }]] : []),
    ],
  };
};
