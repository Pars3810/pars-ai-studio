import type { CharacterProfile, SceneItem } from '../types';

export function getSceneVoiceRole(scene: Pick<SceneItem, 'speaker' | 'voiceRole'>, character?: CharacterProfile) {
  if (character) return ['Kore', 'Zephyr'].includes(character.voiceName) ? 'female' : 'male';
  if (scene.voiceRole) return scene.voiceRole;
  const speaker = scene.speaker.trim().toLocaleLowerCase('tr-TR');
  if (/^(kadın|defne|emel)(\s|$)/u.test(speaker)) return 'female';
  if (/^(erkek|kerem|kâzım|kazım|tolga|ahmet)(\s|$)/u.test(speaker)) return 'male';
  return undefined;
}
