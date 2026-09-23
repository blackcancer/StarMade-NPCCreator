/** @fileoverview Typed, operation-scoped JDBC resources for generated Lua. */

/**
 * Emit helpers that close acquired JDBC resources in reverse order, including failures.
 * SQL-only transaction callbacks reuse one connection and roll back on failure.
 * Commit/close errors are ambiguous and must never cause automatic effect replay.
 * @param openConnection Trusted compiler-owned Lua expression returning a connection.
 * @param schemaExpression Optional trusted Lua expression selecting the SQL schema.
 * @returns Lua helper declarations; no connection opens during code generation.
 */
export function emitJdbcRuntime(openConnection: string, schemaExpression?: string): string {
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
local function _dbRun(query, sql, ...)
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
    if not rs:next() then return nil end
    local kind = rs:getMetaData():getColumnType(1)
    local value
    if kind == 16 or kind == -7 then value = rs:getBoolean(1)
    elseif kind == -6 or kind == 5 or kind == 4 or kind == -5 or kind == 6 or kind == 7 or kind == 8 or kind == 2 or kind == 3 then
      value = rs:getDouble(1)
      if value ~= value or math.abs(value) > 9007199254740991 then error("UNSAFE_JDBC_NUMBER", 0) end
    else value = rs:getString(1) end
    if rs:wasNull() then return nil end
    return value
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
local function _dbGet(sql, ...) return _dbRun(true, sql, ...) end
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
