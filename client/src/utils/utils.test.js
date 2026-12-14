import { describe, expect, it } from 'vitest';
import i18n from '../i18n.js';
import { getFreshnessInfo } from './freshnessLabel.js';
import { validateAndCompressImage } from './imageCompression.js';

describe('Client Utilities', () => {
  const t = i18n.t.bind(i18n);

  it('getFreshnessInfo formats today, yesterday, and days ago', () => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const fourDaysAgo = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    expect(getFreshnessInfo(todayStr, t)).toEqual({ label: 'Harvested today', tone: 'fresh' });
    expect(getFreshnessInfo(yesterday, t)).toEqual({ label: '1 day ago', tone: 'fresh' });
    expect(getFreshnessInfo(fourDaysAgo, t)).toEqual({ label: '4 days ago', tone: 'aged' });
    expect(getFreshnessInfo('', t)).toEqual({ label: '', tone: 'green' });
  });

  it('validateAndCompressImage rejects unsupported types and oversized files', async () => {
    const pdfFile = new File(['abc'], 'doc.pdf', { type: 'application/pdf' });
    await expect(validateAndCompressImage(pdfFile)).rejects.toThrow(/JPG, PNG, or WebP/i);

    const bigBuffer = new Uint8Array(2 * 1024 * 1024 + 100);
    const bigJpg = new File([bigBuffer], 'huge.jpg', { type: 'image/jpeg' });
    await expect(validateAndCompressImage(bigJpg)).rejects.toThrow(/2 MB/i);

    const smallJpg = new File([new Uint8Array(1024)], 'fresh.jpg', { type: 'image/jpeg' });
    const result = await validateAndCompressImage(smallJpg);
    expect(result.type).toBe('image/jpeg');
  });
});
