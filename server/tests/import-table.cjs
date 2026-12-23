const { test } = require('node:test')
const assert = require('node:assert/strict')
const { inspectText, changeColumn, mapCells, alternative } = require('../../web/src/importTable.ts')

const auto = (text) => inspectText(text, 'auto', '')
test('按整批实际分隔符切分，保留字段中的标点和密码末尾的重复符号', () => {
  for (const sep of [
    '--',
    '---',
    '----',
    '-----',
    '------',
    '========',
    '@@@',
    '###',
    '||',
    '|',
    '\t',
    '::',
    ',',
    ':',
    '***',
    '-|-',
    ';;;',
    '________',
    '，',
    '；',
  ]) {
    const samples = [
      ['demo@example.test', 'Example!', '一'],
      ['other@example.test', 'Sample%', '二'],
    ]
    const result = auto(samples.map((row) => row.join(sep)).join('\r\n'))
    assert.equal(result.separator, sep)
    assert.deepEqual(
      result.rows.map((r) => r.cells),
      samples,
    )
    assert(result.rows.every((r) => !r.warning))
  }
  for (const pwd of ['sample!!', 'sample!!!', 'a|b|c', 'a:b:c', 'a-b', 'demo---x']) {
    assert.equal(auto('demo----' + pwd).rows[0].cells[1], pwd)
  }
})
test('空列、空行及相邻分隔符的长度歧义', () => {
  const table = auto('a----b--------\n\nc----d----e@example.test----')
  assert.equal(table.separator, '----')
  assert.deepEqual(table.rows[0].cells, ['a', 'b', '', ''])
  assert.equal(table.rows[1].line, 3)
  assert.equal(alternative(auto('demo--------tag').separator), '----')
  assert.deepEqual(inspectText('demo--------tag', 'custom', '----').rows[0].cells, ['demo', '', 'tag'])
  assert.deepEqual(auto('demo\tpw\t\t').rows[0].cells, ['demo', 'pw', '', ''])
})
test('混合长度、异常行、歧义与错误的手工分隔设置', () => {
  for (const [sep, other] of [
    ['----', '---'],
    ['---', '----'],
  ]) {
    const data = ['a', 'b', 'c'].map((x, i) => [x, 'sample', 'note'].join(i === 1 ? other : sep))
    const table = auto(data.join('\n'))
    assert.equal(table.separator, sep)
    assert.deepEqual(
      table.rows.map((r) => !!r.warning),
      [false, true, false],
    )
  }
  assert(auto('a----b----c\nd---e---f').error)
  assert(inspectText('demo----sample', 'custom', '---').rows[0].warning)
  assert(auto('demo|sample|note\ndemo|sample|note\ndemo|sample').rows[2].warning)
  assert.deepEqual(auto('demo@example.test').fields, ['account'])
  assert(inspectText('a----b', 'custom', '').error)
  assert.deepEqual(inspectText('a[.]b', 'custom', '[.]').rows[0].cells, ['a', 'b'])
  assert.equal(inspectText('a\tb', 'custom', '\\t').fields.length, 2)
})
test('更换列映射不会重新切分，重复选字段可交换，忽略的列不提交', () => {
  const { fields, rows } = auto('demo----sample----标签----备注')
  const withNote = changeColumn(changeColumn(fields, 2, 'ignore'), 3, 'note')
  assert.deepEqual(mapCells(rows[0].cells, withNote), {
    account: 'demo',
    password: 'sample',
    note: '备注',
  })
  const swapped = changeColumn(withNote, 0, 'password')
  assert.deepEqual(mapCells(rows[0].cells, swapped), {
    password: 'demo',
    account: 'sample',
    note: '备注',
  })
  const mixed = auto('one----a----sample@example.test\ntwo----b----' + 'A'.repeat(16))
  assert.equal(mixed.fields[2], 'emailOrKey')
  assert.equal(mapCells(mixed.rows[0].cells, mixed.fields).recovery_email, 'sample@example.test')
  assert.ok(mapCells(mixed.rows[1].cells, mixed.fields).totp_secret)
})
test('第三、四列自动区分辅助邮箱、2FA 和空值，两种顺序均可导入', () => {
  const mail = 'demo@example.test',
    key = 'ABCD2345EFGH'
  for (const [cells, columns] of [
    [
      [key, mail],
      ['totp_secret', 'recovery_email'],
    ],
    [
      [mail, key],
      ['recovery_email', 'totp_secret'],
    ],
    [
      ['', mail],
      ['totp_secret', 'recovery_email'],
    ],
    [
      [mail, ''],
      ['recovery_email', 'totp_secret'],
    ],
    [
      [key, ''],
      ['totp_secret', 'recovery_email'],
    ],
    [
      ['', key],
      ['recovery_email', 'totp_secret'],
    ],
    [[mail], ['recovery_email']],
    [[key], ['totp_secret']],
  ]) {
    const t = auto(['demo', 'sample', ...cells].join('----'))
    assert.deepEqual(t.fields.slice(2), columns)
    const mapped = mapCells(t.rows[0].cells, t.fields)
    assert.equal(mapped.recovery_email, cells.includes(mail) ? mail : undefined)
    assert.equal(mapped.totp_secret, cells.includes(key) ? key : undefined)
  }
})
test('同批次前后顺序混用时按行归类，异常值不能覆盖另一列', () => {
  const mail = 'demo@example.test',
    key = 'ABCD2345EFGHIJKL'
  const table = auto(
    ['a|sample|' + key + '|' + mail, 'b|sample|' + mail + '|' + key, 'c|sample||' + key].join('\n'),
  )
  assert.deepEqual(table.fields.slice(2), ['emailOrKey', 'emailOrKey'])
  for (const row of table.rows) {
    const mapped = mapCells(row.cells, table.fields)
    assert.equal(mapped.totp_secret, key)
    assert.equal(mapped.recovery_email, row.line === 3 ? undefined : mail)
  }
  assert.deepEqual(changeColumn(table.fields, 2, 'totp_secret').slice(2), [
    'totp_secret',
    'recovery_email',
  ])
  assert.throws(() => mapCells(['demo', 'sample', key, key], table.fields))
  assert.throws(() => mapCells(['demo', 'sample', mail, '备注'], table.fields))
})
test('非邮箱的备注、手机号和重复字段不强制归为 2FA', () => {
  for (const value of ['项目值班', '12345678901', '示例说明', 'sample']) {
    const t = auto('demo----sample----' + value + '----demo@example.test')
    assert.deepEqual(t.fields.slice(2), ['', 'recovery_email'])
  }
  assert.deepEqual(auto('demo----sample----ABCD2345EFGH----ABCD2345EFGH').fields.slice(2), [
    'totp_secret',
    '',
  ])
})
