// Server callbacks for Juno. The existing final quest stays playable in worlds
// without factions. Only the treaty route, before payout, grants a mandate.
export function senateDiplomacy(action) {
  const read = action === 'status';
  const labels = ['Neutral','War','Allied','Pending','Sent','Invalid','Denied','Locked','Unavailable','Accepted','Insufficient','Refused'];
  const body = [
    'local ok, result = pcall(function()',
    'local player = dialogObject:getEntity()',
    'local partner = dialogObject:getConverationPartner()',
    'if partner == nil or not player:isOnServer() then return 5 end',
    'local a, b = player:getFactionId(), partner:getFactionId()',
    'local fm = player:getState():getFactionManager()',
    'if a <= 0 or a == b or (b <= 0 and not fm:isNPCFaction(b)) then return 5 end',
    'local source, target = fm:getFaction(a), fm:getFaction(b)',
    'if source == nil or target == nil then return 5 end',
    'local rel = fm:getRelation(a,b):name()',
    'if rel == "FRIEND" then return 2 end',
    'local function between(o) return (o.a == a and o.b == b) or (o.a == b and o.b == a) end',
    'local queue = fm:getRelationOffersToAdd()',
    'for i=0,queue:size()-1 do if between(queue:get(i)) then return 3 end end',
    'local offers = fm:getRelationShipOffers():values():iterator()',
    'while offers:hasNext() do if between(offers:next()) then return 3 end end',
    'local war = rel == "ENEMY"',
    'if not war and rel ~= "NEUTRAL" then return 8 end',
    ...(!read ? [
      'local member = source:getMembersUID():get(player:getName())',
      'if member == nil or not member:hasRelationshipPermission(source) then return 6 end',
      'local mandate = _campaignRead(_playerKey(dialogObject),_campaignRules["journey-Juno"])',
      'if not mandate or mandate.status ~= "active" or mandate.stage ~= "journey-Juno-home" then return 7 end',
      action === 'peace' ? 'if not war then return 0 end' : 'if war then return 1 end',
      'local npc = b < 0 and target:isNPC()',
      'if npc and decision ~= "native" then',
      'if decision == "refuse" then return 11 end',
      'if decision == "reputation" then',
      'if type(threshold) ~= "number" or threshold % 1 ~= 0 then return 8 end',
      'if _repGet(_playerKey(dialogObject),"Juno") < threshold then return 10 end',
      'elseif decision ~= "force" then return 8 end',
      'end',
      'local types = luajava.bindClass("org.schema.game.common.data.player.faction.FactionRelation$RType")',
      'local relation = types.'+(action === 'peace'?'NEUTRAL':'FRIEND')+'.code',
      'if npc and decision ~= "native" then',
      'fm:setRelationServer(a,b,relation)',
      'return 9',
      'end',
      'local proposal = luajava.newInstance("org.schema.game.common.data.player.faction.FactionRelationOffer")',
      'proposal:set(player:getName(),a,b,relation,"Parliament / Juno",false)',
      'fm:relationShipOfferServer(proposal)',
      'return 4'
    ] : ['if war then return 1 end','return 0']),
    'end)',
    'if not ok then return 8 end',
    'return result'
  ];
  return { name:'parliament_'+action, body, parameters:read?[]:[
    {name:'decision',value:'reputation'},{name:'threshold',value:3}
  ], contract:{
    effects:[{resource:'world',scope:'world',access:'read'},...read?[]:[
      {resource:'persistence',scope:'player',access:'read'},{resource:'world',scope:'world',access:'write'}]],
    capabilities:read?['faction.relation']:['faction.relation','faction.offer','faction.set_relation','campaign.read','reputation.read'],
    completion:read?'return-only':'request-only',retry:'never',
    results:labels.map((meaning,code)=>({code,meaning,classification:[3,4,9].includes(code)?'pending':code>=5?'failure':'success'}))
  }};
}
