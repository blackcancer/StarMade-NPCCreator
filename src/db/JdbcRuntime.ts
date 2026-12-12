/** @fileoverview Typed, operation-scoped JDBC resources for generated Lua. */

/**
 * Emit helpers that close acquired JDBC resources in reverse order, including failures.
 * SQL-only transaction callbacks reuse one connection and roll back on failure.
 * Commit/close errors are ambiguous and must never cause automatic effect replay.
 * @param openConnection Trusted compiler-owned Lua expression returning a connection.
 * @param schemaExpression Optional trusted Lua expression selecting the SQL schema.
 * @returns Lua helper declarations; no connection opens during code generation.
 */
export function emitJdbcRuntime(openConnection: string, schemaExpression?: string, batchReads = false): string {
  const scalarRead = `    local kind = rs:getMetaData():getColumnType(1)
    local value
    if kind == 16 or kind == -7 then value = rs:getBoolean(1)
    elseif kind == -6 or kind == 5 or kind == 4 or kind == -5 or kind == 6 or kind == 7 or kind == 8 or kind == 2 or kind == 3 then
      value = rs:getDouble(1)
      if value ~= value or math.abs(value) > 9007199254740991 then error("UNSAFE_JDBC_NUMBER", 0) end
    else value = rs:getString(1) end
    if rs:wasNull() then return nil end
    return value`;
  const rowRead = `    if not rowMode then return _dbReadValue(rs, 1) end
    local columns = rs:getMetaData():getColumnCount()
    if type(columns) ~= "number" or columns ~= math.floor(columns) or columns < 1 or columns > 32 then error("INVALID_JDBC_ROW_COLUMNS", 0) end
    local function readRow()
      local row = {}
      for column = 1, columns do row[column] = _dbReadValue(rs, column) end
      return row
    end
    if rowMode == "row" then return readRow() end
    local rows = {}
    repeat
      if #rows >= 256 then error("JDBC_ROW_LIMIT", 0) end
      rows[#rows + 1] = readRow()
    until not rs:next()
    return rows`;
  return `local function _dbOpen()
  return ${openConnection}
end
local function _dbIdentifier(name)
  if type(name) ~= "string" or #name > 128 or not name:match("^[A-Za-z_][A-Za-z0-9_]*$") then
    error("INVALID_SQL_IDENTIFIER", 0)
  end
  return '"' .. name:upper() .. '"'
end
local function _dbDefault(value, fallback)
  if value == nil then return fallback end
  return value
end
local _dbTransactionContext = luajava.newInstance("java.lang.ThreadLocal")
-- SQL only: never put inventory, credit or other game effects inside this callback.
local function _dbTransaction(callback)
  if _dbTransactionContext:get() ~= nil then error("NESTED_JDBC_TRANSACTION", 0) end
  local connection = _dbOpen()
  local ok, result = pcall(function()
    connection:setAutoCommit(false)
${schemaExpression ? `    connection:setSchema(${schemaExpression})` : ''}
    _dbTransactionContext:set(connection)
    local value = callback()
    _dbTransactionContext:remove()
    connection:commit()
    return value
  end)
  _dbTransactionContext:remove()
  if not ok then
    local rolledBack, failure = pcall(function() connection:rollback() end)
    if not rolledBack then result = tostring(result) .. "; JDBC rollback failed: " .. tostring(failure) end
  end
  local closed, failure = pcall(function() connection:close() end)
  if not closed then
    if ok then ok, result = false, failure
    else result = tostring(result) .. "; JDBC cleanup failed: " .. tostring(failure) end
  end
  if not ok then error(result, 0) end
  return result
end
${batchReads ? `-- NPCC_JDBC_READ_BATCH_V1: compiler-owned metadata, at most 32 columns/256 rows.
local function _dbReadValue(rs, column)
  local kind = rs:getMetaData():getColumnType(column)
  local value
  if kind == 16 or kind == -7 then value = rs:getBoolean(column)
  elseif kind == -6 or kind == 5 or kind == 4 or kind == -5 or kind == 6 or kind == 7 or kind == 8 or kind == 2 or kind == 3 then
    value = rs:getDouble(column)
    if value ~= value or math.abs(value) > 9007199254740991 then error("UNSAFE_JDBC_NUMBER", 0) end
  else value = rs:getString(column) end
  if rs:wasNull() then return nil end
  return value
end
local function _dbOperation(query, rowMode, sql, ...)` : 'local function _dbRun(query, sql, ...)'}
  local args, count, resources = {...}, select("#", ...), {}
  local ok, result = pcall(function()
    local connection = _dbTransactionContext:get()
    if connection == nil then
      connection = _dbOpen()
      resources[#resources + 1] = connection
      connection:setAutoCommit(true)
${schemaExpression ? `      connection:setSchema(${schemaExpression})` : ''}
    end
    local ps = connection:prepareStatement(sql)
    resources[#resources + 1] = ps
    for i = 1, count do
      local value = args[i]
      if value == nil then ps:setNull(i, 0)
      elseif type(value) == "boolean" then ps:setBoolean(i, value)
      elseif type(value) == "string" then ps:setString(i, value)
      elseif type(value) == "number" then
        if value ~= value or math.abs(value) > 9007199254740991 then error("UNSAFE_JDBC_NUMBER", 0) end
        if value == math.floor(value) then ps:setLong(i, value) else ps:setDouble(i, value) end
      else error("UNSUPPORTED_JDBC_PARAMETER", 0) end
    end
    if not query then return ps:executeUpdate() end
    local rs = ps:executeQuery()
    resources[#resources + 1] = rs
    if not rs:next() then return ${batchReads ? 'rowMode == "rows" and {} or nil' : 'nil'} end
${batchReads ? rowRead : scalarRead}
  end)
  for i = #resources, 1, -1 do
    local closed, failure = pcall(function() resources[i]:close() end)
    if not closed then
      if ok then ok, result = false, failure
      else result = tostring(result) .. "; JDBC cleanup failed: " .. tostring(failure) end
    end
  end
  if not ok then error(result, 0) end
  return result
end
${batchReads ? `local function _dbRun(query, sql, ...) return _dbOperation(query, false, sql, ...) end
local function _dbGetRow(sql, ...) return _dbOperation(true, "row", sql, ...) end
local function _dbGetRows(sql, ...) return _dbOperation(true, "rows", sql, ...) end
` : ''}local function _dbGet(sql, ...) return _dbRun(true, sql, ...) end
local function _dbExec(sql, ...) return _dbRun(false, sql, ...) end
local function _dbGetPlayerValue(t, col, player, fallback)
  return _dbDefault(_dbGet("SELECT " .. _dbIdentifier(col) .. " FROM " .. _dbIdentifier(t) .. " WHERE player=?", player), fallback)
end
local function _dbGetPlayerNumber(t, col, player, fallback)
  return _dbDefault(tonumber(_dbGetPlayerValue(t, col, player, fallback)), tonumber(fallback) or 0)
end
local function _dbGetPlayerText(t, col, player, fallback)
  return tostring(_dbGetPlayerValue(t, col, player, _dbDefault(fallback, "")))
end
local function _dbHasPlayerRow(t, player)
  return _dbGet("SELECT 1 FROM " .. _dbIdentifier(t) .. " WHERE player=?", player) ~= nil
end`;
}
