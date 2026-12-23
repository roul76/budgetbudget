const webpack = require('webpack');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

function getGitInfo(cmd, fallback = 'unknown') {
  try {
    return execSync(cmd, { encoding: 'utf8' }).trim();
  } catch {
    return fallback;
  }
}

function getForkRepositoryUrl() {
  const defaultFork = ['https://github.com', 'roul76', 'budgetbudget'].join('/');
  const remoteUrl = getGitInfo('git config --get remote.origin.url', '');
  if (!remoteUrl) {
    return defaultFork;
  }
  return remoteUrl
    .replace(/^git@github\.com:/, 'https://github.com/')
    .replace(/\.git$/, '');
}

function getLogoDataUrl() {
  const candidates = [
    path.join(__dirname, '../src/img/logo.png'),
    path.join(__dirname, '../public/logo192.png'),
    path.join(__dirname, '../assets/icon.png'),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`;
    }
  }
  return '';
}

const gitBranch = getGitInfo('git rev-parse --abbrev-ref HEAD');
const gitCommit = getGitInfo('git rev-parse --short HEAD');
const buildDate =
  new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const upstreamRepository = ['https://github.com', 'Xiphe', 'budgetbudget'].join(
  '/',
);
const forkRepository = getForkRepositoryUrl();

module.exports = {
  mode: 'production',
  entry: './main/index.ts',
  target: 'node',
  externals: {
    electron: 'electron',
  },
  node: {
    __dirname: false,
  },
  plugins: [
    new webpack.DefinePlugin({
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_DESCRIPTION__: JSON.stringify(pkg.description),
      __APP_LICENSE__: JSON.stringify(pkg.license),
      __APP_LOGO__: JSON.stringify(getLogoDataUrl()),
      __UPSTREAM_AUTHOR__: JSON.stringify('Hannes Diercks (Xiphe)'),
      __UPSTREAM_REPOSITORY__: JSON.stringify(upstreamRepository),
      __FORK_MAINTAINER__: JSON.stringify('roul76'),
      __FORK_REPOSITORY__: JSON.stringify(forkRepository),
      __GIT_BRANCH__: JSON.stringify(gitBranch),
      __GIT_COMMIT__: JSON.stringify(gitCommit),
      __BUILD_DATE__: JSON.stringify(buildDate),
    }),
  ],
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
    ],
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  output: {
    filename: 'dist.js',
    libraryTarget: 'commonjs2',
    path: __dirname,
  },
};
