import * as cheerio from 'cheerio';
import { ParseError } from './errors.js';

/**
 * Cheerio HTML parser wrapper helper.
 */
export function parseHtml(html: string): cheerio.CheerioAPI {
  try {
    return cheerio.load(html);
  } catch (err: any) {
    throw new ParseError(`HTML parsing error: ${err.message}`);
  }
}
