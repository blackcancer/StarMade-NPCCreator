import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import javax.script.Compilable;
import javax.script.ScriptEngineManager;
import javax.script.SimpleBindings;
import javax.vecmath.Vector3f;
import com.bulletphysics.collision.broadphase.DbvtBroadphase;
import com.bulletphysics.collision.dispatch.DefaultCollisionConfiguration;
import com.bulletphysics.collision.dispatch.CollisionDispatcher;
import com.bulletphysics.collision.dispatch.GhostPairCallback;
import com.bulletphysics.dynamics.DiscreteDynamicsWorld;
import com.bulletphysics.dynamics.constraintsolver.SequentialImpulseConstraintSolver;
import it.unimi.dsi.fastutil.objects.ObjectArrayFIFOQueue;
import org.junit.Assert;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.CoerceLuaToJava;
import org.schema.common.util.linAlg.Vector3i;
import org.schema.game.common.data.creature.AICharacter;
import org.schema.game.common.data.player.PlayerState;
import org.schema.game.common.data.player.dialog.*;
import org.schema.game.common.data.world.Sector;
import org.schema.game.common.data.world.SimpleTransformableSendableObject;
import org.schema.game.common.data.world.Universe;
import org.schema.game.server.ai.CharacterAIEntity;
import org.schema.game.server.controller.GameServerController;
import org.schema.game.server.controller.pathfinding.AbstractPathFindingHandler;
import org.schema.game.server.controller.pathfinding.SegmentPathFindingHandler;
import org.schema.game.server.controller.pathfinding.SegmentPathRequest;
import org.schema.game.server.data.GameServerState;
import org.schema.schine.ai.stateMachines.FiniteStateMachine;
import org.schema.schine.graphicsengine.core.Timer;

/**
 * Original API-only sequence oracle. Native pathfinder, movement FSM, Bullet
 * character action and activation consumer run on a bounded synthetic scene.
 * No position write after initPhysics, path injection or activation-bit write.
 * No live socket, gravity-ground/contact, grouped door or full server-tick claim.
 * Reuses the owned toll/catalog bootstrap, not copied engine implementation.
 */
public final class NativeMovementSequenceFixture {
  private NativeMovementSequenceFixture() { }
  public static void verify(String compiledSource, boolean physics, boolean worker) throws Exception {
    new NativeMovementSequenceFixture().execute(compiledSource, physics, worker);
  }
  private void execute(String compiledSource, boolean physics, boolean worker) throws Exception {
    // EngineSettings initializes texture-pack discovery even in a headless VM.
    Files.createDirectories(Path.of("data/textures/block/sequence-fixture"));
    var gate = new NativeTollFixture("SequenceActor", 100);
    var server = (GameServerState) gate.owner.getState();
    var sectors = new it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<Sector>();
    sectors.put(42, NativePlayerSaveFixture.allocate(Sector.class));
    NativePlayerSaveFixture.field(Universe.class, server.getUniverse(), "sectors", sectors);
    NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, gate.owner, "sectorId", 42);
    gate.owner.setId(60000); gate.addGate();
    AICharacter body = new AICharacter(server); body.setId(60001);
    NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, body, "sectorId", 42);
    body.initialize(); body.getInitialTransform().setIdentity();
    body.getInitialTransform().origin.set(0, 0.465f, 0);
    body.initPhysics(); body.newNetworkObject(); body.setAffinity(gate.owner);
    var partner = body.getOwnerState();
    PlayerState player = new PlayerState(server); player.setId(60002); player.setName("SequenceActor"); player.setCredits(100);
    var ai = new AICreatureDialogAI("sequence-fixture", player, null);
    NativePlayerSaveFixture.field(AICreatureDialogAI.class, ai, "converationPartner", partner);
    for (var value : new SimpleTransformableSendableObject[]{body, gate.owner})
      server.getLocalAndRemoteObjectContainer().getLocalObjects().put(value.getId(), value);
    server.getLocalAndRemoteObjectContainer().getLocalObjects().put(player.getId(), player);
    var manager = player.getPlayerConversationManager();
    var conversation = new PlayerConversation(player, partner, manager);
    NativePlayerSaveFixture.field(PlayerConversation.class, conversation, "dialogAI", ai);
    NativePlayerSaveFixture.field(PlayerConversationManager.class, manager, "conversation", conversation);
    var bindings = new SimpleBindings();
    ((Compilable) new ScriptEngineManager().getEngineByName("luaj")).compile(compiledSource).eval(bindings);
    var created = ((LuaValue) bindings.get("create")).call(CoerceJavaToLua.coerce(ai), CoerceJavaToLua.coerce(bindings));
    var graph = (DialogSystem) CoerceLuaToJava.coerce(created, DialogSystem.class);
    var machines = new HashMap<String,FiniteStateMachine<?>>();
    var program = new DialogProgram(manager, false, machines);
    var machine = new DialogStateMachine(ai, program, graph.getFromState());
    machines.put("default", machine); program.reinit(machines); ai.setCurrentProgram(program);
    NativePlayerSaveFixture.field(PlayerConversation.class, conversation, "currentState", graph.getFromState());
    var arrival = graph.getDirectStates().get("sequence-arrival");
    var opened = graph.getDirectStates().get("sequence-opened");
    Assert.assertNotNull(arrival); Assert.assertNotNull(opened);
    var callbacks = new ObjectArrayFIFOQueue<AbstractPathFindingHandler<?,?>>();
    NativePlayerSaveFixture.field(GameServerState.class, server, "pathFindingCallbacks", callbacks);
    // Delay only thread start so the real queued request is independently
    // observable before the native worker consumes it. No enqueue override.
    var finder = new SegmentPathFindingHandler(server) { @Override protected void init() { } };
    NativePlayerSaveFixture.field(GameServerController.class, server.getController(), "segmentPathFinder", finder);
    try {
      var configuration = new DefaultCollisionConfiguration();
      var dispatcher = new CollisionDispatcher(configuration);
      var broadphase = new DbvtBroadphase();
      broadphase.getOverlappingPairCache().setInternalGhostPairCallback(new GhostPairCallback());
      var world = new DiscreteDynamicsWorld(dispatcher, broadphase, new SequentialImpulseConstraintSolver(), configuration);
      world.setGravity(new Vector3f());
      world.addCollisionObject(body.getPhysicsDataContainer().getObject(), (short)32, (short)-1);
      world.addAction(body.getCharacterController());
      var timer = new Timer(); NativePlayerSaveFixture.field(Timer.class, timer, "delta", 0.05f);
      var movement = new CharacterAIEntity("sequence-movement", body); movement.start();
      for (int step = 0; step < 6; step++) machine.update();
      Assert.assertSame("compiled movement must reach its arrival wait", arrival, ai.getStateCurrent());
      Assert.assertFalse(ai.isAtBlock(19, 16, 16));
      Field queueField = AbstractPathFindingHandler.class.getDeclaredField("queue"); queueField.setAccessible(true);
      var requests = (ObjectArrayFIFOQueue<?>) queueField.get(finder);
      Assert.assertEquals("movement return -1 is not a submission receipt", 1, requests.size());
      var request = (SegmentPathRequest) requests.first();
      Assert.assertEquals(new Vector3i(16,16,16), request.getFrom(new Vector3i()));
      Assert.assertEquals(new Vector3i(19,16,16), request.getTo(new Vector3i()));
      Assert.assertSame(partner, request.getCallback()); Assert.assertSame(gate.owner, request.getSegmentController());
      Assert.assertFalse(gate.owner.getSegmentBuffer().getPointUnsave(1,2,3).isActive());
      Assert.assertEquals(0, gate.owner.getBlockActivationBuffer().size());
      System.out.println("SEQUENCE_NATIVE_PATH_SUBMISSION_CONFIRMED");
      if (worker) finder.start();
      long deadline = System.nanoTime() + (worker ? 5_000_000_000L : 0L);
      synchronized (callbacks) {
        while (callbacks.isEmpty() && System.nanoTime() < deadline) callbacks.wait(10);
        Assert.assertFalse("native path callback must be independently received", callbacks.isEmpty());
        callbacks.dequeue().handleReturn(); callbacks.notifyAll();
      }
      Assert.assertNotNull("actual path callback must supply native path", partner.getCurrentPath());
      Assert.assertFalse(partner.getCurrentPath().isEmpty());
      Assert.assertFalse("path calculation is not arrival", ai.isAtBlock(19,16,16));
      var inspector = (LuaValue) bindings.get("_npcWaitInspect"); Assert.assertNotNull(inspector);
      long framesStarted = System.nanoTime();
      for (int step = 0; step < 40; step++) {
        movement.getCurrentProgram().getOtherMachine("MOVE").update();
        partner.moveToTarget(timer);
        if (physics) world.stepSimulation(0.05f,1,0.05f);
        Thread.sleep(2); ai.updateOnActive(timer);
        if (!ai.isAtBlock(19,16,16))
          Assert.assertEquals("door must not be requested before physical arrival", 0, gate.owner.getBlockActivationBuffer().size());
        System.out.println("SEQUENCE_FRAME " + step + " position=" + body.getWorldTransform().origin
          + " arrived=" + ai.isAtBlock(19,16,16) + " monotonic_ms=" + (System.nanoTime() - framesStarted) / 1_000_000L
          + " pending=" + inspector.call(CoerceJavaToLua.coerce(ai)).get("pending").checkint());
      }
      Assert.assertTrue("native Bullet arrival cannot be replaced by a movement return", ai.isAtBlock(19,16,16));
      Assert.assertSame("block wait must not infer completion from activation submission", opened, ai.getStateCurrent());
      Assert.assertEquals("door action must submit exactly one native activation", 1, gate.owner.getBlockActivationBuffer().size());
      Assert.assertFalse(gate.owner.getSegmentBuffer().getPointUnsave(1,2,3).isActive());
      gate.consumeGate(true);
      Thread.sleep(2); ai.updateOnActive(timer);
      Assert.assertSame("actual door observation must resume the compiled sequence", graph.getDirectStates().get("sequence-done"), ai.getStateCurrent());
      Assert.assertTrue(gate.owner.getSegmentBuffer().getPointUnsave(1,2,3).isActive());
      Assert.assertEquals(0, gate.owner.getBlockActivationBuffer().size());
      Assert.assertEquals(100, player.getCredits());
      var inspection = inspector.call(CoerceJavaToLua.coerce(ai));
      Assert.assertEquals(0, inspection.get("pending").checkint());
      Assert.assertEquals(2, inspection.get("receiptOrder").length());
      for (int index = 1; index <= 2; index++) {
        var receipt = inspection.get("receipts").get(inspection.get("receiptOrder").get(index));
        Assert.assertEquals(0, receipt.get("code").checkint());
        Assert.assertEquals("confirmed", receipt.get("navigation").checkjstring());
        Assert.assertTrue("native condition must be observed while pending and after its effect", receipt.get("observations").checkint() >= 2);
        System.out.println("SEQUENCE_NATIVE_WAIT_RECEIPT " + index + " observations=" + receipt.get("observations").checkint()
          + " code=" + receipt.get("code").checkint() + " navigation=" + receipt.get("navigation").checkjstring());
      }
      world.removeAction(body.getCharacterController());
      world.removeCollisionObject(body.getPhysicsDataContainer().getObject());
      System.out.println("SEQUENCE_PHYSICAL_ARRIVAL_AND_CONSUMED_DOOR_CONFIRMED");
    } finally {
      finder.shutdown(); finder.join(5000);
      Assert.assertFalse("native pathfinder worker must terminate", finder.isAlive());
    }
  }
}
