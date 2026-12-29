import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const found = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));

export const launch = (args = []) => {
  if (!found) throw new Error('Set BROWSER_PATH to a Chrome or Edge executable');
  return puppeteer.launch({ executablePath: found, headless: true, args });
};
