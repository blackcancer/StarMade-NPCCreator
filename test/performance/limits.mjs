/** @fileoverview Original bounded LuaJ probes; observed limits come from the selected JVM, not remembered constants. */

/** Source programs exercise locals, call registers, upvalues, constants and nesting independently. */
export function luaLimitProbes() {
  const probes = [];
  const add = (family, count, source) => probes.push({ name: family + '-' + count, family, count, source });
  for (const count of [198, 200, 201]) add('locals', count,
    'local f = function()\n' + Array.from({ length: count }, (_, index) => `local v${index} = ${index}`).join('\n')
    + `\nreturn v${count - 1}\nend\nassert(f() == ${count - 1})`);
  for (const count of [244, 248, 249, 250, 251]) add('call-registers', count,
    `local function count(...) return select("#", ...) end\nassert(count(${Array(count).fill('1').join(',')}) == ${count})`);
  for (const count of [59, 60, 61, 100, 200]) add('upvalues', count,
    'local f = function()\n' + Array.from({ length: count }, (_, index) => `local v${index} = 1`).join('\n')
    + '\nreturn function() return ' + Array.from({ length: count }, (_, index) => `v${index}`).join(' + ')
    + ` end\nend\nassert(f()() == ${count})`);
  for (const count of [1024, 8192, 32768]) add('constants', count,
    'local f = function() local values = {}\n' + Array.from({ length: count }, (_, index) => `values["key_${index}"] = ${index}`).join('\n')
    + `\nreturn values.key_${count - 1}\nend\nassert(f() == ${count - 1})`);
  for (const count of [20, 190, 201]) add('nesting', count,
    'return ' + 'function() return '.repeat(count) + '0' + ' end'.repeat(count));
  for (const count of [250, 1000, 5000]) {
    const rows = ['local helpers = {}'];
    for (let start = 0; start < count; start += 32) {
      rows.push(`helpers[${start / 32 + 1}] = function(nodes)`);
      for (let index = start; index < Math.min(count, start + 32); index++) rows.push(`nodes[${index + 1}] = {"NODE_${index}", ${index}}`);
      rows.push('end');
    }
    rows.push('local nodes = {}; for index = 1, #helpers do helpers[index](nodes) end',
      `assert(#nodes == ${count}); assert(nodes[${count}][1] == "NODE_${count - 1}"); assert(nodes[${count}][2] == ${count - 1})`);
    add('bounded-functions', count, rows.join('\n'));
  }
  return probes;
}
