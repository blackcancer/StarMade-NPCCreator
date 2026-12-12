// Server-only side actions. The quest's A stage authorizes the operation.
// Reserve before dispatch so a disconnected pilot cannot replay an effect.
const encounters = {
  derby: ['world.spawn', `
local sector = state:getUniverse():getSector(p:getCurrentSectorId())
if sector:isProtected() or sector:isPersonalOrTestSector() or sector:isTutorialSector() then return 3 end
local catalog = luajava.bindClass("org.schema.game.server.controller.BluePrintController").blueprintsNeutralStations
local plan = catalog:getBlueprint("Derelict Alpha")
local box = plan:getBb()
local radius = math.max(box.min:length(),box.max:length()) * 2 + 150
local transform = luajava.newInstance("com.bulletphysics.linearmath.Transform")
transform:setIdentity()
local distance = state:getSectorSizeWithoutMargin() * 0.30
if distance + radius >= state:getSectorSizeWithoutMargin() / 2 then return 3 end
local delta = luajava.newInstance("javax.vecmath.Vector3f")
local found = false
for i=0,15 do
  local a = i * math.pi / 8
  transform.origin:set(distance * math.cos(a),0,distance * math.sin(a))
  local entities = sector:getEntities():iterator()
  found = true
  while entities:hasNext() do
    local e = entities:next()
    delta:set(transform.origin)
    delta:sub(e:getWorldTransform().origin)
    if delta:length() < radius + e:getBoundingSphereTotal().radius then
      found = false
      break
    end
  end
  if found then break end
end
if not found or not state:getBluePrintsToSpawn():isEmpty() then return 3 end
local buffer = luajava.bindClass("java.nio.ByteBuffer"):allocate(10240)
local stats = luajava.newInstance("org.schema.game.server.data.blueprint.ChildStats",false)
local location = luajava.newInstance("org.schema.common.util.linAlg.Vector3i",p:getCurrentSector())
local outline = catalog:loadBluePrint(state,"NPCC_Wreck_"..port,transform,-1,0,plan,location,nil,"<system>",buffer,false,nil,stats)
outline.scrap = true
local coordinates = tostring(location).." / XYZ "..tostring(transform.origin)
claim(coordinates)
state:getBluePrintsToSpawn():add(outline)
beacon(coordinates)
return 0`],
  tides: ['player.health', `
if not _cooldownActive(player,"dive") or not _flagGet(player,"air") then return 3 end
local hp = p:getHealth()
if hp <= 0 or hp >= p:getMaxHealth() or p:isSpawnProtected() then return 3 end
claim()
p:handleServerHealthAndCheckAliveOnServer(math.min(hp+25,p:getMaxHealth()),nil)
if p:getHealth() <= hp then return 4 end
return 0`],
  choir: ['sector.broadcast', `
if _worldGet("tone_"..port,"") ~= tone then return 3 end
local listeners = state:getPlayerStatesByName():values():iterator()
local recipients = {}
while listeners:hasNext() do
  local other = listeners:next()
  if other:getCurrentSectorId() == p:getCurrentSectorId() and other:getId() ~= p:getId() then
    table.insert(recipients,other)
  end
end
if #recipients == 0 then return 3 end
claim()
for _,other in ipairs(recipients) do
  local msg = luajava.newInstance("org.schema.schine.network.server.ServerMessage",dialogObject:format(port.." / "..tone.." / "..p:getName()),1)
  msg.receiverPlayerId = other:getId()
  other:sendServerMessage(msg)
end
return 0`],
  archiveRun: ['player.mail', `
if _flagGet(player,"sealed") or p:getClientChannel() == nil then return 3 end
claim()
state:getServerPlayerMessager():send("NPCC Archive",p:getName(),port,recordText)
return 0`],
  glass: ['sector.drop', `
local sector = state:getUniverse():getSector(p:getCurrentSectorId())
if sector:isProtected() or sector:isPersonalOrTestSector() or sector:isTutorialSector() then return 3 end
local pos = luajava.newInstance("javax.vecmath.Vector3f",p:getFirstControlledTransformable():getWorldTransform().origin)
local forward = p:getForward(luajava.newInstance("javax.vecmath.Vector3f"))
forward:scale(2)
pos:add(forward)
claim()
sector:getRemoteSector():addItem(pos,5,-1,units)
return 0`]
};

export function encounter(key,port,signal,scene,quantity) {
  const [capability,script]=encounters[key];
  const shared=['derby','choir','glass'].includes(key);
  const parameters=[{name:'port',value:port}];
  if (key==='choir') parameters.push({name:'tone',value:signal});
  if (key==='glass') parameters.push({name:'units',value:quantity});
  if (key==='archiveRun') parameters.push({name:'recordText',value:port+' · '+scene});
  const body=[
    'local ok, result = pcall(function()',
    'local p = dialogObject:getEntity()',
    'if not p:isOnServer() then return 4 end',
    'local state, player = p:getState(), _playerKey(dialogObject)',
    'local quest = "journey-"..port',
    'local run = _campaignRead(player,_campaignRules[quest])',
    'if not run or run.status ~= "active" then return 1 end',
    'local authorized = run.stage == quest.."-a"',
    'local id = "encounter/"..port',
    shared?'local reserved = _worldGet(id,"")':'local reserved = _memGetText(player,id,"")',
    ...key==='derby'?[
      'local function beacon(coords)',
      '  local text = "NPCC_Wreck_"..port.." / "..coords',
      '  local msg = luajava.newInstance("org.schema.schine.network.server.ServerMessage",dialogObject:format(text),1)',
      '  msg.receiverPlayerId = p:getId()',
      '  p:sendServerMessage(msg)',
      'end',
      'if reserved ~= "" then beacon(reserved) return 2 end',
      'if not authorized then return 1 end'
    ]:['if not authorized then return 1 end','if reserved ~= "" then return 2 end'],
    'local function claim(coords)',
    shared?'  _dbExec(\'INSERT INTO npc_world_state ("KEY","VALUE") VALUES (?,?)\',id,coords or tostring(p:getCurrentSector()))':
      '  _dbExec("INSERT INTO npc_memory (player,k,v) VALUES (?,?,?)",player,_moduleKey(id),"1")',
    'end',
    ...script.trim().split('\n'),
    'end)',
    'if not ok then return 4 end',
    'return result'
  ];
  return {name:'expedition_'+key,body,parameters,contract:{
    effects:[{resource:'world',scope:'world',access:'write'},{resource:'persistence',scope:shared?'world':'player',access:'write'}],
    capabilities:['campaign.read','world.write',capability],completion:'request-only',retry:'never',
    results:['Sent','Locked','Used','Blocked','Unavailable'].map((meaning,code)=>({code,meaning,classification:code?'failure':'pending'}))
  }};
}
