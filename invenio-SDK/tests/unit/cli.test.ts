import { describe, it, expect } from 'vitest';
import { parseArgs, buildMpvCommand } from '../../src/cli/index.js';

describe('parseArgs', () => {
  it('parses command, positionals, and string flags', () => {
    const args = parseArgs(['search', 'Inception', '--provider', 'Egydead', '--page', '2']);
    expect(args.command).toBe('search');
    expect(args.positional).toEqual(['Inception']);
    expect(args.flags['provider']).toBe('Egydead');
    expect(args.flags['page']).toBe('2');
  });

  it('treats --json/--debug/--help as booleans', () => {
    const args = parseArgs(['providers', '--json', '--language', 'ar']);
    expect(args.flags['json']).toBe(true);
    expect(args.flags['language']).toBe('ar');
  });

  it('joins multi-word queries via positionals', () => {
    const args = parseArgs(['doctor', 'The', 'Godfather']);
    expect(args.positional).toEqual(['The', 'Godfather']);
  });

  it('treats a leading flag as no command', () => {
    const args = parseArgs(['--help']);
    expect(args.command).toBe('');
    expect(args.flags['help']).toBe(true);
  });

  it('returns empty command for no argv', () => {
    expect(parseArgs([]).command).toBe('');
  });
});

describe('buildMpvCommand', () => {
  it('embeds headers when present', () => {
    const cmd = buildMpvCommand({
      url: 'https://cdn.example.com/master.m3u8',
      quality: '1080p',
      type: 'hls',
      headers: { Referer: 'https://example.com/' },
      subtitles: [],
      provider: 'X',
    });
    expect(cmd).toContain('mpv "https://cdn.example.com/master.m3u8"');
    expect(cmd).toContain('Referer: https://example.com/');
  });

  it('omits the header flag when headers are empty', () => {
    const cmd = buildMpvCommand({
      url: 'https://cdn.example.com/v.mp4',
      quality: '720p',
      type: 'mp4',
      headers: {},
      subtitles: [],
      provider: 'X',
    });
    expect(cmd).toBe('mpv "https://cdn.example.com/v.mp4"');
  });
});
