import type { VideoProject } from '../types';

export function seriesKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}

export function belongsToSeries(video: VideoProject, name: string): boolean {
  return video.storyMode !== 'standalone' && seriesKey(video.seriesName) === seriesKey(name);
}

export class SeriesEpisodeConflict extends Error {}
