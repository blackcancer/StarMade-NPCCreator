import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { describe, it } from 'mocha';
import { installWorkspaceNeighbours } from '../ui/src/workspaceNeighbours.js';

const native = Blockly.ConnectionDB.prototype.getNeighbours;
function setup(points) {
  const db = new Blockly.ConnectionDB({});
  for (const point of points) db.addConnection(point, point.y);
  const workspace = { connectionDBList: [undefined, db] };
  const retire = installWorkspaceNeighbours(Blockly, workspace);
  assert.equal(typeof retire, 'function');
  return { db, retire, workspace };
}
const same = (db, point, radius) => assert.deepEqual(db.getNeighbours(point, radius), Reflect.apply(native, db, [point, radius]));

function renderedCase(positions, indexed) {
  const db=new Blockly.ConnectionDB({}),workspace={connectionDBList:[undefined,db],connectionChecker:{}};
  const retire=indexed?installWorkspaceNeighbours(Blockly,workspace):()=>false;
  const points=positions.map(([x,y])=>{
    const connection=new Blockly.RenderedConnection({workspace},1);
    connection.moveTo(x,y);return connection;
  });
  return {db,workspace,points,retire};
}
const movementState=row=>({positions:row.points.map(c=>[c.x,c.y,c.trackedState]),order:row.db.connections.map(c=>row.points.indexOf(c))});

describe('Native connection neighbourhood index', () => {
  it('owns only rendered instances and preserves exact native moves, returns and database order',()=>{
    const original=Blockly.RenderedConnection.prototype.moveTo;
    for(const positions of [[[0,0]],[[0,0],[1,1],[2,2]],[[0,0],[1,0],[2,0]]]) {
      const control=renderedCase(positions,false),indexed=renderedCase(positions,true);
      assert.equal(Blockly.RenderedConnection.prototype.moveTo,original);
      assert.equal(Object.hasOwn(indexed.points[0],'moveTo'),true);
      for(const coordinates of [[0,0],[1,1],[1,1],[2,0],[2,0],[-0,-0],[NaN,0],[Infinity,0],[0,Infinity],[4,4]]) {
        const expected=control.points[0].moveTo(...coordinates),actual=indexed.points[0].moveTo(...coordinates);
        assert.equal(actual,expected);assert.deepEqual(movementState(indexed),movementState(control));
      }
      indexed.db.removeConnection(indexed.points[0],indexed.points[0].y);
      assert.equal(Object.hasOwn(indexed.points[0],'moveTo'),false);
      indexed.retire();indexed.retire();
      for(const connection of indexed.points)assert.equal(Object.hasOwn(connection,'moveTo'),false);
      assert.equal(control.retire(),false);
    }
  });
  it('does not suppress native assignments, provider callbacks or borrowed receivers',()=>{
    const control=renderedCase([[0,0],[10,10]],false),indexed=renderedCase([[0,0],[10,10]],true);
    const owned=indexed.points[0].moveTo;
    assert.equal(owned.call(indexed.points[1],10,10),control.points[1].moveTo(10,10));
    assert.deepEqual(movementState(indexed),movementState(control));
    for(const row of [control,indexed])Object.defineProperty(row.points[0],'x',{writable:false});
    assert.throws(()=>control.points[0].moveTo(0,0),TypeError);
    assert.throws(()=>indexed.points[0].moveTo(0,0),TypeError);
    assert.deepEqual(movementState(indexed),movementState(control));
    indexed.retire();
    const custom=renderedCase([[0,0]],true),point=custom.points[0];let calls=0;
    const remove=custom.db.removeConnection;
    custom.db.removeConnection=function(...args){calls++;return Reflect.apply(remove,this,args);};
    assert.equal(point.moveTo(0,0),true);assert.equal(calls,1);
    custom.retire();assert.equal(Object.hasOwn(point,'moveTo'),false);
  });
  it('retires actual membership after borrowed removal and preserves later instance ownership',()=>{
    const first=renderedCase([[0,0]],true),second=renderedCase([[10,10]],true);
    const connection=second.points[0],method=connection.moveTo;
    first.db.removeConnection.call(second.db,connection,10);
    assert.equal(Object.hasOwn(connection,'moveTo'),false);
    first.db.addConnection.call(second.db,connection,10);
    assert.equal(Object.hasOwn(connection,'moveTo'),true);
    const replacement=()=>17;connection.moveTo=replacement;
    second.retire();assert.equal(connection.moveTo,replacement);assert.equal(connection.moveTo(),17);
    first.retire();
    const foreign=renderedCase([[1,1]],false).points[0];
    assert.equal(method.call(foreign,1,1),true);
  });
  it('delegates coordinate/state/database accessors without additional reads or writes',()=>{
    for(const key of ['x','y','trackedState','db']) {
      const counts=[];
      for(const indexed of [false,true]) {
        const row=renderedCase([[0,0],[10,10]],indexed),point=row.points[0];
        let value=point[key],reads=0,writes=0;
        Object.defineProperty(point,key,{configurable:true,get(){reads++;return value;},set(next){writes++;value=next;}});
        assert.equal(point.moveTo(0,0),true);
        counts.push({reads,writes,order:row.db.connections.map(c=>row.points.indexOf(c))});row.retire();
      }
      assert.deepEqual(counts[1],counts[0],key+' getter/setter observations');
    }
  });
  it('delegates mutable providers, membership failures and tracking changes, with no prototype edits',()=>{
    for(const change of ['find','calculate','array','foreign-row','array-splice','untracked','missing','remove-getter']) {
      const observations=[];
      for(const indexed of [false,true]) {
        const row=renderedCase([[0,0],[10,10]],indexed),point=row.points[0];let calls=0;
        if(change==='find'||change==='calculate') {
          const key=change==='find'?'findIndexOfConnection':'calculateIndexForYPos',method=row.db[key];
          Object.defineProperty(row.db,key,{configurable:true,get(){calls++;return method;}});
        }
        if(change==='array')row.db.connections=[...row.db.connections];
        if(change==='foreign-row')row.db.addConnection({x:20,y:20},20);
        if(change==='array-splice') {
          const splice=Array.prototype.splice;
          row.db.connections.splice=function(...args){calls++;return Reflect.apply(splice,this,args);};
        }
        if(change==='untracked') {
          row.db.removeConnection(point,0);point.trackedState=Blockly.RenderedConnection.TrackedState.UNTRACKED;
        }
        if(change==='missing')row.db.connections=[];
        if(change==='remove-getter') {
          const remove=row.db.removeConnection;
          Object.defineProperty(row.db,'removeConnection',{configurable:true,get(){calls++;return remove;}});
        }
        let result,error;try{result=point.moveTo(0,0);}catch(failure){error=failure.message;}
        observations.push({result,error,calls,state:movementState(row)});row.retire();
      }
      assert.deepEqual(observations[1],observations[0],change+' must retain native results and side effects');
    }
  });
  it('does not enrol unknown rendered providers, foreign instances or immutable method ownership',()=>{
    for(const provider of [{...Blockly,RenderedConnection:null},{...Blockly,RenderedConnection:{prototype:Blockly.RenderedConnection.prototype}},Blockly]) {
      const row=renderedCase([[0,0]],false);
      if(provider===Blockly)Object.preventExtensions(row.points[0]);
      const retire=installWorkspaceNeighbours(provider,row.workspace);
      assert.equal(Object.hasOwn(row.points[0],'moveTo'),false);retire();
    }
    const row=renderedCase([],true),plain={x:0,y:0},point=new Blockly.RenderedConnection({workspace:row.workspace},1);
    Object.defineProperty(point,'moveTo',{value:Blockly.RenderedConnection.prototype.moveTo,configurable:true});
    row.db.addConnection(point,0);row.db.addConnection(plain,0);
    assert.equal(point.moveTo,Blockly.RenderedConnection.prototype.moveTo);row.retire();
  });
  it('keeps native relocation when another row has an exceptional Y insertion',()=>{
    for(const y of [NaN,Infinity,-Infinity]) {
      const control=renderedCase([[0,0],[1,y]],false),indexed=renderedCase([[0,0],[1,y]],true);
      assert.equal(Object.hasOwn(indexed.points[1],'moveTo'),false);
      for(const next of [0,1,-1]) {
        const observations=[];
        for(const row of [control,indexed]) {
          let result,error;try{result=row.points[0].moveTo(0,next);}catch(failure){error=failure.message;}
          observations.push({result,error,state:movementState(row)});
        }
        assert.deepEqual(observations[1],observations[0]);
      }
      indexed.retire();
    }
  });
  it('enrols existing native membership and retires even a subsequently frozen method descriptor',()=>{
    const row=renderedCase([[0,0],[10,10]],false);
    const retire=installWorkspaceNeighbours(Blockly,row.workspace);
    assert.equal(Object.hasOwn(row.points[0],'moveTo'),true);
    assert.equal(row.points[0].moveTo(0,0),true);
    const method=row.points[1].moveTo;
    Object.defineProperty(row.points[1],'moveTo',{configurable:false});
    retire();assert.equal(row.points[1].moveTo,method);
    assert.equal(row.points[1].moveTo(10,10),true,'retired nonconfigurable method must delegate native movement');
  });
  it('delegates dynamic or inherited coordinate providers without extra getter evaluations', () => {
    const {db,retire}=setup([{id:'left',x:0,y:0},{id:'right',x:64,y:0}]);
    for(const axis of ['x','y']) {
      let reads=0;
      const point={x:0,y:0};Object.defineProperty(point,axis,{get(){return reads++===0?0:64;}});
      const expected=native.call(db,point,1),expectedReads=reads;reads=0;
      assert.deepEqual(db.getNeighbours(point,1),expected);assert.equal(reads,expectedReads);
      assert.equal(point[axis],64,'the provider really changes after its first native read');
    }
    let calls=0;const callable=()=>{calls++;return 'coordinate sentinel';};
    assert.equal(callable(),'coordinate sentinel');
    for(const point of [Object.create({x:0,y:0}),{x:0},{y:0},0,callable,null]) {
      if(point===null)assert.throws(()=>db.getNeighbours(point,28),TypeError);
      else same(db,point,28);
    }
    assert.equal(calls,1,'neither indexed nor native coordinate lookup calls a function-valued point');
    retire();
    let reads=0;
    for(const axis of ['x','y']) {
      const dynamic={x:0,y:0};Object.defineProperty(dynamic,axis,{get(){reads++;return 0;}});
      const row=setup([dynamic,{x:64,y:0}]);reads=0;
      const expected=native.call(row.db,{x:0,y:0},1),expectedReads=reads;reads=0;
      assert.deepEqual(row.db.getNeighbours({x:0,y:0},1),expected);assert.equal(reads,expectedReads);
      row.retire();
    }
  });
  it('preserves native identity and ordered results at exact boundaries and equal-Y ties', () => {
    for (const points of [[], [{x:0,y:0}], [{x:0,y:0},{x:0,y:0}],
      Array.from({length:80},(_,index)=>({x:(index%9-4)*16,y:Math.floor(index/9-4)*16}))]) {
      const {db,retire}=setup(points);
      for(const x of [-128,-64,-28,0,28,64,128])for(const y of [-128,-64,-28,0,28,64,128]) {
        for(const radius of [0.000001,1,16,28,32,64,100])same(db,{x,y},radius);
      }
      retire();retire();assert.equal(db.getNeighbours,native);
      for(const key of ['getNeighbours','addConnection','removeConnection'])assert.equal(Object.hasOwn(db,key),false);
    }
  });
  it('agrees with the independent pinned native method on a deterministic randomized corpus', () => {
    let seed=0x13245678;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let trial=0;trial<80;trial++) {
      const points=Array.from({length:Math.floor(random()*150)},()=>({x:Math.floor(random()*1000-500)/4,y:Math.floor(random()*1000-500)/4}));
      const {db,retire}=setup(points);
      for(let query=0;query<100;query++)same(db,{x:random()*512-256,y:random()*512-256},random()*100+0.001);
      retire();
    }
  });
  it('invalidates on insertion, removal, coordinate moves and native mutation failure', () => {
    const point={x:0,y:0},other={x:20,y:20},{db,retire}=setup([point,other]);
    same(db,{x:0,y:0},28);
    const added={x:1,y:1};db.addConnection(added,added.y);same(db,{x:0,y:0},28);
    db.removeConnection(point,point.y);point.x=100;point.y=100;db.addConnection(point,point.y);same(db,{x:100,y:100},28);
    assert.throws(()=>db.removeConnection({x:0,y:0},0),/Unable to find/);same(db,{x:20,y:20},28);
    db.connections=[{x:1,y:1}];same(db,{x:0,y:0},28);retire();
  });
  it('delegates exceptional numbers, oversized searches and foreign mutations unchanged', () => {
    const {db,retire}=setup([{x:0,y:0},{x:100,y:100}]);
    for(const radius of [0,-1,NaN,Infinity,0.00000001,1000,1000000001])same(db,{x:0,y:0},radius);
    for(const point of [{x:NaN,y:0},{x:0,y:NaN},{x:Infinity,y:0},{x:0,y:Infinity},{x:2**31,y:0},{x:0,y:2**31}])same(db,point,28);
    const query=db.getNeighbours,foreign=new Blockly.ConnectionDB({});foreign.addConnection({x:1,y:1},1);
    assert.deepEqual(query.call(foreign,{x:0,y:0},28),native.call(foreign,{x:0,y:0},28));
    db.addConnection=Blockly.ConnectionDB.prototype.addConnection;same(db,{x:0,y:0},28);
    db.removeConnection=Blockly.ConnectionDB.prototype.removeConnection;same(db,{x:0,y:0},28);
    db.getNeighbours=native;retire();assert.equal(db.getNeighbours,native);
    for(const bad of [{x:NaN,y:0},{x:0,y:NaN},{x:2**31,y:0},{x:0,y:2**31}]) {
      const test=setup([bad]);same(test.db,{x:0,y:0},28);test.retire();
    }
  });
  it('leaves unsupported providers, modified methods and non-extensible objects untouched', () => {
    const db=new Blockly.ConnectionDB({});
    for(const [provider,workspace]of [[null,{}],[{...Blockly,VERSION:'other'},{}],
      [{...Blockly,ConnectionDB:null},{}],[Blockly,null],[Blockly,{connectionDBList:null}],
      [Blockly,{connectionDBList:[]}],[Blockly,{connectionDBList:[{}]}]])assert.equal(installWorkspaceNeighbours(provider,workspace)(),false);
    const workspace={connectionDBList:[db]},original=Blockly.ConnectionDB.prototype.getNeighbours;
    db.getNeighbours=original;assert.equal(installWorkspaceNeighbours(Blockly,workspace)(),false);delete db.getNeighbours;
    for(const replacement of [undefined,()=>[]]) {
      Blockly.ConnectionDB.prototype.getNeighbours=replacement;
      try{assert.equal(installWorkspaceNeighbours(Blockly,workspace)(),false);
        if(replacement)assert.deepEqual(db.getNeighbours({x:0,y:0},28),[]);
      }finally{Blockly.ConnectionDB.prototype.getNeighbours=original;}
    }
    db.connections=null;assert.equal(installWorkspaceNeighbours(Blockly,workspace)(),false);db.connections=[];
    Object.preventExtensions(db);assert.equal(installWorkspaceNeighbours(Blockly,workspace)(),false);
  });
  it('invalidates actual receivers of borrowed native mutations, without undoing a newer installation', () => {
    const first=setup([{x:0,y:0}]),second=setup([{x:100,y:100}]);
    same(first.db,{x:0,y:0},28);same(second.db,{x:100,y:100},28);
    const point={x:101,y:101};first.db.addConnection.call(second.db,point,point.y);same(second.db,{x:100,y:100},28);
    first.db.removeConnection.call(second.db,point,point.y);same(second.db,{x:100,y:100},28);
    const foreign=new Blockly.ConnectionDB({});first.db.addConnection.call(foreign,point,point.y);
    first.db.removeConnection.call(foreign,point,point.y);assert.equal(foreign.connections.length,0);
    for(const key of ['addConnection','removeConnection','getNeighbours'])delete first.db[key];
    const newer=installWorkspaceNeighbours(Blockly,first.workspace);first.retire();
    same(first.db,{x:0,y:0},28);newer();second.retire();
  });
});
