import { describe, expect, it } from 'vitest';
import { addresseeOf } from '@/lib/speech/addressee';

const muse = { agentId: 'muse', name: 'My Muse', provider: 'meta_muse' } as const;
const claude = {
  agentId: 'claude',
  name: 'Web Developer',
  provider: 'anthropic_claude_duet',
} as const;
const dot = { agentId: 'dot', name: 'Dots', provider: 'openai_chatgpt_dots' } as const;
const team = [muse, claude, dot];
const whom = (text: string) => {
  const addressee = addresseeOf(text, team);
  return addressee === null || addressee === 'everyone' ? addressee : addressee.agentId;
};

describe('whom a sentence is said to', () => {
  it.each([
    ['Muse, what do you think?', 'muse'],
    ['muse what is the best name', 'muse'],
    ['My Muse tell me more', 'muse'],
    ['Hey Claude can you check that', 'claude'],
    ['okay web developer what about the login page', 'claude'],
    ['Chat GPT what do you say', 'dot'],
    ['My Dot, kya khayal hai?', 'dot'],
    ['acha Muse tum batao', 'muse'],
    ['Muse aur batao', 'muse'],
    ['What do you think, Muse?', 'muse'],
    ['tumhara kya khayal hai Claude', 'claude'],
    ['I want to ask Muse about the price', 'muse'],
    ['Mujhe Muse se poochna hai ke naam kaisa hai', 'muse'],
    ['Muse se baat karni hai', 'muse'],
    ['Claude, is Muse right about this?', 'claude'],
    ['Claude what do you think about the idea of Muse', 'claude'],
    ['میوز، تمہارا کیا خیال ہے؟', 'muse'],
    ['میوز میں چاہتا ہوں کہ تم بتاؤ', 'muse'],
    ['کلاؤڈ آپ بتائیں', 'claude'],
    ['چیٹ جی پی ٹی یہ کیسے ہوگا', 'dot'],
    ['म्यूज़ तुम बताओ', 'muse'],
    ['सुनो क्लॉड यह कैसे होगा', 'claude'],
  ])('is one agent when it is called by name: %s', (text, agent) => {
    expect(whom(text)).toBe(agent);
  });

  it.each([
    ['news what do you think about it', 'muse'],
    ['hey news how are you', 'muse'],
    ['Cloud, how long will it take?', 'claude'],
    ['cloud tum batao', 'claude'],
    ['نیوز تم بتاؤ', 'muse'],
  ])('survives a misheard name: %s', (text, agent) => {
    expect(whom(text)).toBe(agent);
  });

  it.each([
    'What is the best name for our platform?',
    'Sab se acha naam kya hai?',
    'I think Muse is right, what do you say?',
    'Muse ka idea acha tha, ab kya karein?',
    "Muse's idea was good, what now?",
    'میوز کی بات ٹھیک ہے، آگے کیا کریں؟',
    'What do you think about Muse?',
    'news about the launch should go out today',
    'Cloud hosting is expensive, what are the options?',
    'Cloud par kitna kharcha hoga?',
    'Did you read the news',
    'My cloud bill is too high',
    'My best idea is a shorter name',
    '',
  ])('is nobody in particular when a name is only mentioned: %s', (text) => {
    expect(whom(text)).toBeNull();
  });

  it.each([
    'Everyone, what do you think?',
    'aap sab batao',
    'آپ سب کی کیا رائے ہے؟',
    'Muse and Claude, compare the two names',
    'Muse aur Claude tum dono batao',
    'Muse and everyone, listen',
  ])('is everyone when all or several are called: %s', (text) => {
    expect(whom(text)).toBe('everyone');
  });

  it('is everyone when two agents share the name, and one when their own names differ', () => {
    const other = { agentId: 'other', name: 'Lasme', provider: 'meta_muse' } as const;
    expect(addresseeOf('Muse, hello', [{ ...muse, name: 'Designer' }, other])).toBe('everyone');
    expect(addresseeOf('Muse, hello', [muse, other])).toEqual({ agentId: 'muse' });
    expect(addresseeOf('Lasme, hello', [muse, other])).toEqual({ agentId: 'other' });
  });
});
