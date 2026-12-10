import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('profile nickname claim field and submit action fill the available card content width', () => {
  assert.match(app, /display:'flex',flexDirection:'column',gap:8,width:'100%',minWidth:0,alignItems:'stretch',boxSizing:'border-box'/);
  assert.match(app, /containerStyle=\{\{width:'100%',minWidth:0,boxSizing:'border-box',marginBottom:0,alignSelf:'stretch'\}\}/);
  assert.match(app, /width:'100%',minWidth:0,minHeight:44,alignSelf:'stretch',boxSizing:'border-box'/);
});
