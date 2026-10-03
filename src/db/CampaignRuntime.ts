/** Compiler-owned structured campaign adapter over existing world/JDBC/journal/native-save primitives. */
import { CAMPAIGN_SCHEMAS, PERSISTENCE_TABLE_SCHEMAS, schemaColumns } from './SqlSchema.js';
import { luaStringLiteral } from '../emitter/LuaText.js';
import { decodeDialogueCampaignBundle, resolveDialogueCampaign, type DialogueCampaignBundle } from '../core/DialogueCampaigns.js';

/** All inputs have passed the closed schema. No source expression is accepted as declaration data. */
function luaData(value: unknown): string {
  if (value === null) return 'nil';
  if (typeof value === 'string') return luaStringLiteral(value);
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return '{' + value.map(luaData).join(',') + '}';
  const data = value as Record<string, unknown>;
  return '{' + Object.keys(data).sort().map(key => '[' + luaStringLiteral(key) + ']=' + luaData(data[key])).join(',') + '}';
}

/** Emit only admitted central rules. The emitted store must follow the shared HSQLDB identity and effect journal. */
export function emitCampaignRuntime(value: DialogueCampaignBundle): string {
  const decoded = decodeDialogueCampaignBundle(value);
  if (!decoded.bundle) throw new Error('INVALID_CAMPAIGN_BUNDLE');
  const bundle = decoded.bundle;
  const declarations = Object.entries(CAMPAIGN_SCHEMAS).map(([table, columns]) =>
    '_dbExec(' + luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS ' + table.toLowerCase() + ' (' + columns + ')') + ')').join('\n');
  const rules = '{' + bundle.campaigns.map(campaign => {
    const resolved = resolveDialogueCampaign(campaign);
    return '[' + luaStringLiteral(campaign.questRef) + ']=' + luaData({ qid: campaign.scope.moduleId + ':' + campaign.scope.key,
      descriptor: resolved.descriptor, stages: campaign.stages, definition: campaign.definition });
  }).join(',') + '}';
  return `-- NPCC_CAMPAIGNS_V1 ${encodeURIComponent(JSON.stringify(bundle))}
local _campaignRules = ${rules}
local _campaignHasContract = _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME='NPC_CAMPAIGN_CONTRACT'",_dbSchema) > 0
local _campaignStoreTables = _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME IN ('NPC_CAMPAIGN_DEFINITIONS','NPC_CAMPAIGN_STATES','NPC_CAMPAIGN_INVOCATIONS')",_dbSchema)
if _campaignHasContract and (_dbGet("SELECT COUNT(*) FROM npc_campaign_contract") ~= 1 or _dbGet("SELECT version FROM npc_campaign_contract WHERE id=1") ~= 1) then error("UNSUPPORTED_CAMPAIGN_STORE: existing data preserved",0) end
if _campaignHasContract and _campaignStoreTables ~= 3 then error("INCOMPLETE_CAMPAIGN_STORE: existing data preserved",0) end
if not _campaignHasContract and _campaignStoreTables > 0 then error("UNVERSIONED_CAMPAIGN_STORE: existing data preserved",0) end
${declarations}
_dbExec(${luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS npc_reputation (' + schemaColumns(PERSISTENCE_TABLE_SCHEMAS.NPC_REPUTATION) + ')')})
_dbExec("MERGE INTO npc_campaign_contract AS c USING (VALUES(1)) AS v(id) ON c.id=v.id WHEN NOT MATCHED THEN INSERT(id,version) VALUES(1,1)")
if _dbGet("SELECT COUNT(*) FROM npc_campaign_contract") ~= 1 or _dbGet("SELECT version FROM npc_campaign_contract WHERE id=1") ~= 1 then error("UNSUPPORTED_CAMPAIGN_STORE",0) end
local function _campaignInteger(value,minimum,maximum)
  if type(value) ~= "number" or value ~= value or value < minimum or value > maximum or value % 1 ~= 0 then error("CAMPAIGN_NUMBER_RANGE",0) end
  return value
end
local function _campaignPart(value) return #value .. ":" .. value end
local function _campaignUuid() return tostring(luajava.bindClass("java.util.UUID"):randomUUID()) end
local function _campaignContains(values,value)
  for _,candidate in ipairs(values) do if candidate == value then return true end end
  return false
end
local function _campaignAtBlock(dialogObject,objective)
  local classes = luajava.bindClass("java.lang.Class")
  local partner = dialogObject:getConverationPartner()
  if partner == nil or not classes.isInstance(classes:forName("org.schema.game.common.data.creature.AIPlayer"),partner) then return false end
  local creature = partner:getCreature()
  if creature == nil then return false end
  local affinity = creature:getAffinity()
  if affinity == nil or not classes.isInstance(classes:forName("org.schema.game.common.controller.SegmentController"),affinity) then return false end
  local observed = dialogObject:isAtBlock(objective.x,objective.y,objective.z)
  if type(observed) ~= "boolean" then error("CAMPAIGN_POSITION_UNAVAILABLE",0) end
  return observed
end
for _,rule in pairs(_campaignRules) do
  local fresh = _campaignUuid()
  rule.version = _dbTransaction(function()
    _dbExec("MERGE INTO npc_campaign_definitions AS d USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(64)),CAST(? AS LONGVARCHAR))) AS v(q,r,d) ON d.quest_id=v.q WHEN NOT MATCHED THEN INSERT VALUES(v.q,v.r,v.d)",rule.qid,fresh,rule.descriptor)
    if _dbGet("SELECT descriptor FROM npc_campaign_definitions WHERE quest_id=?",rule.qid) ~= rule.descriptor then error("CAMPAIGN_RULE_MIGRATION_REQUIRED: existing definition preserved",0) end
    local version = _dbGet("SELECT rule_version FROM npc_campaign_definitions WHERE quest_id=?",rule.qid)
    _effectText(version,64)
    return version
  end)
end
local function _campaignRead(player,rule)
  local instance = _dbGet("SELECT instance_id FROM npc_campaign_states WHERE player=? AND quest_id=?",player,rule.qid)
  if instance == nil then return nil end
  _effectText(instance,64)
  if _dbGet("SELECT rule_version FROM npc_campaign_states WHERE player=? AND quest_id=?",player,rule.qid) ~= rule.version then error("CAMPAIGN_STATE_VERSION_CONFLICT",0) end
  local state = {instance=instance,status=_dbGet("SELECT status FROM npc_campaign_states WHERE player=? AND quest_id=?",player,rule.qid),
    stage=_dbGet("SELECT stage_id FROM npc_campaign_states WHERE player=? AND quest_id=?",player,rule.qid),
    revision=_campaignInteger(_dbGet("SELECT revision FROM npc_campaign_states WHERE player=? AND quest_id=?",player,rule.qid),0,9007199254740991),
    closed=_dbGet("SELECT closed_at FROM npc_campaign_states WHERE player=? AND quest_id=?",player,rule.qid)}
  if state.status == "active" then
    if state.closed ~= nil or not _campaignContains(rule.stages,state.stage) then error("INVALID_CAMPAIGN_STATE",0) end
  elseif state.status == "complete" or state.status == "failed" or state.status == "abandoned" then
    if state.stage ~= nil then error("INVALID_CAMPAIGN_STATE",0) end
    _campaignInteger(state.closed,0,9007199254740991)
  else error("INVALID_CAMPAIGN_STATE",0) end
  return state
end
local function _campaignStatus(player,questRef)
  local rule = _campaignRules[questRef]
  if rule == nil then error("CAMPAIGN_REFERENCE_REQUIRED",0) end
  local state = _campaignRead(player,rule)
  return state ~= nil and state.status or "none"
end
local function _campaignAttach(dialogObject,npcDefinitionId)
  local player,invocation = _playerKey(dialogObject),_campaignUuid()
  _dbTransaction(function()
    for _,rule in pairs(_campaignRules) do
      local state = _campaignRead(player,rule)
      _dbExec("INSERT INTO npc_campaign_invocations VALUES(?,?,?,?,?,NULL)",player,invocation,rule.qid,npcDefinitionId,state ~= nil and state.instance or nil)
    end
  end)
  return {player=player,invocation=invocation,npc=npcDefinitionId}
end
local function _campaignSame(left,right)
  if left == nil or right == nil then return left == right end
  return left.instance == right.instance and left.status == right.status and left.stage == right.stage and left.revision == right.revision and left.closed == right.closed
end
local function _campaignWrite(player,rule,before,nextState)
  if not _campaignSame(_campaignRead(player,rule),before) then error("CAMPAIGN_CAS_LOST",0) end
  if before == nil then
    _dbExec("INSERT INTO npc_campaign_states VALUES(?,?,?,?,?,?,?,?)",player,rule.qid,rule.version,nextState.instance,nextState.status,nextState.stage,nextState.revision,nextState.closed)
  else
    if _dbExec("UPDATE npc_campaign_states SET instance_id=?,status=?,stage_id=?,revision=?,closed_at=? WHERE player=? AND quest_id=? AND instance_id=? AND revision=?",nextState.instance,nextState.status,nextState.stage,nextState.revision,nextState.closed,player,rule.qid,before.instance,before.revision) ~= 1 then error("CAMPAIGN_CAS_LOST",0) end
  end
end
local function _campaignFailure(handle,phase,failure)
  local evidence = "phase=" .. phase .. "; " .. string.sub(tostring(failure),1,60000)
  local safe = false
  if phase == "prepared" then safe = pcall(_effectFinish,handle,"prepared","failed",evidence) end
  if not safe then pcall(_effectReconcile,handle,evidence) end
  error("CAMPAIGN_EFFECT_FAILED: " .. handle.id .. "; " .. tostring(failure),0)
end
local function _campaignTransition(dialogObject,session,questRef,transitionRef)
  local player = _playerKey(dialogObject)
  if type(session) ~= "table" or session.player ~= player then error("CAMPAIGN_INVOCATION_PLAYER_CONFLICT",0) end
  local rule = _campaignRules[questRef]
  if rule == nil then error("CAMPAIGN_REFERENCE_REQUIRED",0) end
  local transition
  for _,candidate in ipairs(rule.definition.transitions) do if candidate.id == transitionRef then transition=candidate end end
  if transition == nil or not _campaignContains(transition.npcRefs,session.npc) then error("CAMPAIGN_ACTOR_NOT_AUTHORIZED",0) end
  if _dbGet("SELECT npc_definition_id FROM npc_campaign_invocations WHERE player=? AND invocation_id=? AND quest_id=?",player,session.invocation,rule.qid) ~= session.npc then error("CAMPAIGN_INVOCATION_CONFLICT",0) end
  local attached = _dbGet("SELECT attached_instance FROM npc_campaign_invocations WHERE player=? AND invocation_id=? AND quest_id=?",player,session.invocation,rule.qid)
  local started = _dbGet("SELECT started_instance FROM npc_campaign_invocations WHERE player=? AND invocation_id=? AND quest_id=?",player,session.invocation,rule.qid)
  local bound = started ~= nil and started or attached
  local objectives,withdraw,requirements = {},{},{}
  for _,id in ipairs(transition.objectiveRefs) do
    for _,objective in ipairs(rule.definition.objectives) do
      if objective.id == id then
        objectives[#objectives+1]=objective
        if objective.kind == "deliver-items" then withdraw[objective.typeId]=(withdraw[objective.typeId] or 0)+objective.count end
        if objective.kind == "hold-items" then requirements[objective.typeId]=math.max(requirements[objective.typeId] or 0,objective.count) end
      end
    end
  end
  local hasEffects = transition.rewardRef ~= nil or next(withdraw) ~= nil
  local identity
  if transition.kind == "start" or not hasEffects then identity=session.invocation else identity=bound end
  if identity == nil then return 1 end
  local id = "campaign:" .. _campaignPart(rule.qid) .. _campaignPart(identity) .. transition.id
  local payload = "campaign/v1:" .. _campaignPart(rule.version) .. _campaignPart(rule.qid) .. transition.id
  local handle = _effectClaim(player,id,payload,_campaignUuid())
  if handle.status == "committed" then return 0 end
  if handle.status ~= "pending" then error("CAMPAIGN_" .. handle.status .. ": " .. id,0) end
  local phase = "prepared"
  local ok,result = pcall(function()
    local function refuse(reason) _effectFinish(handle,"prepared","failed",reason); return 1 end
    local before = _campaignRead(player,rule)
    local now = _campaignInteger(luajava.bindClass("java.lang.System"):currentTimeMillis(),0,9007199254740991)
    if transition.kind == "start" then
      if started ~= nil then return refuse("stale start invocation") end
      if not (before == nil and attached == nil or before ~= nil and attached == before.instance) then return refuse("stale attached occurrence") end
      if before ~= nil then
        if before.status == "active" then return refuse("already active") end
        if rule.definition.repeatability == "never" or rule.definition.repeatability == "after-complete" and before.status ~= "complete" then return refuse("not repeatable") end
        if now < before.closed or now-before.closed < rule.definition.cooldownMs then return refuse("cooldown or clock regression") end
      end
      for _,prerequisite in ipairs(rule.definition.prerequisites) do if _campaignStatus(player,prerequisite.questRef) ~= prerequisite.status then return refuse("prerequisite") end end
    else
      if before == nil or before.instance ~= bound then return refuse("stale instance") end
      if before.status ~= "active" or before.stage ~= transition.fromStageRef then return refuse("stage mismatch") end
      if before.revision == 9007199254740991 then return refuse("revision overflow") end
    end
    local entity = dialogObject:getEntity()
    local credits = _campaignInteger(entity:getCredits(),0,9007199254740991)
    for _,objective in ipairs(objectives) do
      if objective.kind == "credits" and credits < objective.amount then return refuse("credits objective") end
      if objective.kind == "at-block" and not _campaignAtBlock(dialogObject,objective) then return refuse("NPC position objective") end
      if objective.kind == "quest-status" and _campaignStatus(player,objective.questRef) ~= objective.status then return refuse("quest objective") end
      if objective.kind == "extension-event" then error("CAMPAIGN_EXTENSION_REQUIRED",0) end
    end
    for typeId,count in pairs(withdraw) do _campaignInteger(count,1,2147483647); requirements[typeId]=math.max(requirements[typeId] or 0,count) end
    local reward
    for _,candidate in ipairs(rule.definition.rewards) do if candidate.id == transition.rewardRef then reward=candidate end end
    local inventory = entity:getInventory()
    local quantities = {}
    for typeId,count in pairs(requirements) do
      if inventory == nil then return refuse("inventory unavailable") end
      if not luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):isValidType(typeId) then error("CAMPAIGN_ITEM_UNAVAILABLE",0) end
      quantities[typeId]=_campaignInteger(inventory:getOverallQuantity(typeId),0,2147483647)
      if quantities[typeId] < count then return refuse("inventory objective") end
    end
    local reputation = 0
    if reward ~= nil then
      if reward.credits > 9007199254740991-credits then return refuse("credits overflow") end
      if reward.count > 0 then
        if inventory == nil then return refuse("reward inventory unavailable") end
        if not luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):isValidType(reward.typeId) then error("CAMPAIGN_ITEM_UNAVAILABLE",0) end
        quantities[reward.typeId]=_campaignInteger(inventory:getOverallQuantity(reward.typeId),0,2147483647)
        if quantities[reward.typeId]-(withdraw[reward.typeId] or 0)+reward.count > 2147483647 then return refuse("inventory overflow") end
      end
      if reward.reputationNpcRef ~= nil then
        reputation=_campaignInteger(_dbGet("SELECT score FROM npc_reputation WHERE player=? AND npc_id=?",player,reward.reputationNpcRef) or 0,-2147483648,2147483647)
        if reputation+reward.reputationDelta < -2147483648 or reputation+reward.reputationDelta > 2147483647 then return refuse("reputation overflow") end
      end
    end
    local nextState = {instance=transition.kind == "start" and _campaignUuid() or before.instance,
      status=transition.kind == "complete" and "complete" or transition.kind == "fail" and "failed" or transition.kind == "abandon" and "abandoned" or "active",
      stage=transition.toStageRef,revision=transition.kind == "start" and 0 or before.revision+1}
    if nextState.status ~= "active" then nextState.closed=now end
    local savePlan
    if next(withdraw) ~= nil or reward ~= nil and (reward.count > 0 or reward.credits > 0) then
      savePlan=_effectSavePlan(entity,(next(withdraw) ~= nil or reward.count > 0) and inventory or nil)
    end
    local withdrawalTypes = {}
    for typeId in pairs(withdraw) do withdrawalTypes[#withdrawalTypes+1]=typeId end
    table.sort(withdrawalTypes)
    for _,typeId in ipairs(withdrawalTypes) do
      local count = withdraw[typeId]
      _effectStage(handle,phase,"inventory_pending","campaign delivery"); phase="inventory_pending"
      local changed = luajava.newInstance("it.unimi.dsi.fastutil.ints.IntOpenHashSet")
      inventory:decreaseBatch(typeId,count,changed)
      if inventory:getOverallQuantity(typeId) ~= quantities[typeId]-count or entity:getCredits() ~= credits then error("CAMPAIGN_WITHDRAWAL_UNCONFIRMED",0) end
      inventory:sendInventoryModification(changed)
      _effectStage(handle,phase,"inventory_confirmed","exact withdrawal readback"); phase="inventory_confirmed"
    end
    if reward ~= nil and reward.count > 0 then
      _effectStage(handle,phase,"inventory_pending","campaign reward"); phase="inventory_pending"
      local delivered = dialogObject:giveType(reward.typeId,reward.count)
      local expected = quantities[reward.typeId]-(withdraw[reward.typeId] or 0)
      if delivered == -1 and inventory:getOverallQuantity(reward.typeId) == expected and entity:getCredits() == credits and next(withdraw) == nil then
        _effectFinish(handle,phase,"failed","inventory full; unchanged"); return 1
      end
      if delivered ~= 0 or inventory:getOverallQuantity(reward.typeId) ~= expected+reward.count then error("CAMPAIGN_DELIVERY_UNCONFIRMED",0) end
      _effectStage(handle,phase,"inventory_confirmed","exact reward readback"); phase="inventory_confirmed"
    end
    if reward ~= nil and reward.credits > 0 then
      _effectStage(handle,phase,"credits_pending","campaign credits"); phase="credits_pending"
      if entity:getCredits() ~= credits then error("CAMPAIGN_BALANCE_CHANGED",0) end
      entity:setCredits(credits+reward.credits)
      if entity:getCredits() ~= credits+reward.credits then error("CAMPAIGN_CREDIT_UNCONFIRMED",0) end
    end
    if savePlan ~= nil then
      _effectStage(handle,phase,"native_save_pending","campaign native checkpoint"); phase="native_save_pending"
      local saved=_effectSaveNative(savePlan)
      _effectStage(handle,phase,"native_save_confirmed",saved); phase="native_save_confirmed"
    end
    _effectFinish(handle,phase,"committed","campaign state and effects confirmed",function()
      _campaignWrite(player,rule,before,nextState)
      if transition.kind == "start" then
        if _dbExec("UPDATE npc_campaign_invocations SET started_instance=? WHERE player=? AND invocation_id=? AND quest_id=? AND started_instance IS NULL",nextState.instance,player,session.invocation,rule.qid) ~= 1 then error("CAMPAIGN_INVOCATION_CONFLICT",0) end
      end
      if reward ~= nil and reward.reputationNpcRef ~= nil then
        if (_dbGet("SELECT score FROM npc_reputation WHERE player=? AND npc_id=?",player,reward.reputationNpcRef) or 0) ~= reputation then error("CAMPAIGN_REPUTATION_CHANGED",0) end
        _dbExec("MERGE INTO npc_reputation AS r USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS INTEGER))) AS v(p,n,s) ON r.player=v.p AND r.npc_id=v.n WHEN MATCHED THEN UPDATE SET score=v.s WHEN NOT MATCHED THEN INSERT VALUES(v.p,v.n,v.s)",player,reward.reputationNpcRef,reputation+reward.reputationDelta)
      end
    end)
    return 0
  end)
  if not ok then _campaignFailure(handle,phase,result) end
  return result
end`;
}
