import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUtteranceIntent } from './commandParser.ts';
import { getDialectDefinition, getVoicePreset } from './voiceCatalog.ts';

test('recognizes Arabic and English direct motion commands', () => {
  assert.equal(parseUtteranceIntent('ارقص').animation, 'dancing');
  assert.equal(parseUtteranceIntent('ارقص').type, 'motion_command');

  assert.equal(parseUtteranceIntent('امشِ').animation, 'walking');
  assert.equal(parseUtteranceIntent('اجلس').animation, 'sitting');
  assert.equal(parseUtteranceIntent('قف').animation, 'standing');
  assert.equal(parseUtteranceIntent('لوح بيدك').animation, 'waving');
  assert.equal(parseUtteranceIntent('اضحك').animation, 'laughing');
  assert.equal(parseUtteranceIntent('نم').animation, 'sleeping');

  const wake = parseUtteranceIntent('استيقظ');
  assert.equal(wake.type, 'motion_command');
  assert.equal(wake.wakeUp, true);

  const come = parseUtteranceIntent('تعال');
  assert.equal(come.type, 'motion_command');
  assert.equal(come.comeCloser, true);
});

test('does not confuse normal questions with motion commands', () => {
  assert.equal(parseUtteranceIntent('كيف أمشي بسرعة أكبر؟').type, 'conversation');
  assert.equal(parseUtteranceIntent('لماذا يرقص الناس في الأعراس؟').type, 'conversation');
  assert.equal(parseUtteranceIntent('هل تستطيع أن تنام مثل البشر؟').type, 'conversation');
  assert.equal(parseUtteranceIntent('Why do birds dance?').type, 'conversation');
});

test('detects voice dialect switch commands', () => {
  const sanaani = parseUtteranceIntent('تحدث باللهجة الصنعانية');
  assert.equal(sanaani.type, 'dialect_command');
  assert.equal(sanaani.dialectSwitch, 'sanaani');

  const egyptian = parseUtteranceIntent('تكلم بالمصري');
  assert.equal(egyptian.type, 'dialect_command');
  assert.equal(egyptian.dialectSwitch, 'egyptian');
});

test('resolves all voice presets and Yemeni dialects safely', () => {
  assert.equal(getVoicePreset('radio').geminiVoiceName, 'Fenrir');
  assert.equal(getVoicePreset('child_girl').geminiVoiceName, 'Zephyr');
  assert.equal(getDialectDefinition('adeni').code, 'adeni');
  assert.equal(getDialectDefinition('taizi').code, 'taizi');
});
