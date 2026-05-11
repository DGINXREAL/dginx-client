import { describe, it, expect } from 'vitest';
import { splitByQuery } from '@/renderer/components/schema/highlight';

describe('splitByQuery', () => {
  it('returns a single non-match segment when query is empty', () => {
    expect(splitByQuery('User', '')).toEqual([{ text: 'User', match: false }]);
  });

  it('returns a single non-match segment when query is whitespace', () => {
    expect(splitByQuery('User', '   ')).toEqual([{ text: 'User', match: false }]);
  });

  it('returns a single non-match segment when text has no match', () => {
    expect(splitByQuery('Post', 'user')).toEqual([{ text: 'Post', match: false }]);
  });

  it('splits text around a single case-insensitive match', () => {
    expect(splitByQuery('createUser', 'user')).toEqual([
      { text: 'create', match: false },
      { text: 'User', match: true },
    ]);
  });

  it('splits text around multiple matches', () => {
    expect(splitByQuery('userUser', 'user')).toEqual([
      { text: 'user', match: true },
      { text: 'User', match: true },
    ]);
  });

  it('preserves the original casing of matched substrings', () => {
    expect(splitByQuery('UserProfile', 'user')).toEqual([
      { text: 'User', match: true },
      { text: 'Profile', match: false },
    ]);
  });

  it('handles match at the end of the string', () => {
    expect(splitByQuery('myUser', 'user')).toEqual([
      { text: 'my', match: false },
      { text: 'User', match: true },
    ]);
  });
});
