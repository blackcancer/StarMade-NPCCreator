import java.lang.reflect.Field;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.HashMap;
import java.util.List;
import javax.script.SimpleBindings;
import javax.script.Compilable;
import javax.script.ScriptEngineManager;
import org.junit.Assert;
import org.luaj.vm2.Globals;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.CoerceLuaToJava;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.schema.game.common.data.player.PlayerState;
import org.schema.game.common.data.player.dialog.*;
import org.schema.game.common.data.creature.AICharacter;
import org.schema.game.common.data.creature.AICharacterPlayer;
import org.schema.game.common.data.creature.AIPlayer;
import org.schema.game.common.data.creature.AICreature;
import org.schema.game.common.controller.Ship;
import org.schema.game.common.data.world.Universe;
import org.schema.game.common.data.world.Sector;
import org.schema.game.common.data.world.SimpleTransformableSendableObject;
import org.schema.game.server.data.GameServerState;
import org.schema.game.server.controller.GameServerController;
import org.schema.schine.ai.stateMachines.FiniteStateMachine;
import org.schema.schine.ai.stateMachines.Transition;
import org.schema.schine.graphicsengine.core.Timer;
import org.schema.schine.network.NetworkStateContainer;
import org.schema.schine.network.server.ServerState;

/** Original installed-engine fixture: real FSM/queue, synthetic loaded objects; not live-game. */
public final class NativeBoundedWaitFixture {
  /** Real JVM denial for Field.setAccessible; unrelated permissions stay allowed. */
  @SuppressWarnings("removal")
  private static final class FieldAccessDenial extends SecurityManager {
    int denials;
    @Override public void checkPermission(java.security.Permission permission) {
      if (permission instanceof java.lang.reflect.ReflectPermission
          && permission.getName().equals("suppressAccessChecks")) {
        for (var frame : Thread.currentThread().getStackTrace()) {
          if (frame.getClassName().equals("java.lang.reflect.Field")) {
            denials++;
            throw new SecurityException("NPCC_TEST_FIELD_ACCESS_DENIED");
          }
        }
      }
    }
  }
  /** Original test-only system loader: forbid adapter dependencies, not native APIs. */
  public static final class AdmissionClassLoader extends java.net.URLClassLoader {
    private static java.net.URL[] classpath() throws java.net.MalformedURLException {
      String[] entries = System.getProperty("java.class.path").split(java.io.File.pathSeparator);
      var urls = new java.net.URL[entries.length];
      for (int index = 0; index < entries.length; index++) urls[index] = Path.of(entries[index]).toUri().toURL();
      return urls;
    }
    public AdmissionClassLoader(ClassLoader parent) throws java.net.MalformedURLException {
      super(classpath(), ClassLoader.getPlatformClassLoader());
    }
    @Override protected Class<?> loadClass(String name, boolean resolve) throws ClassNotFoundException {
      if (name.startsWith("net.bytebuddy.")) throw new ClassNotFoundException(name);
      return super.loadClass(name, resolve);
    }
  }
  private final Timer TIMER = new Timer();
  private Globals lua;
  private GameServerState server;
  private int serial = 10000;
  private Class<?> admittedEntryClass;
  private final class Context {
    final PlayerState player = new PlayerState(server);
    final AICreatureDialogAI ai;
    final PlayerConversationManager manager;
    final AICharacter body;
    final AICharacterPlayer partner;
    final DialogTextState waiting;
    final DialogTextState[] outcomes = new DialogTextState[4];
    final DialogStateMachine machine;
    final PlayerConversation conversation;
    String generation;
    boolean neutral = true;
    Context() throws Exception { this(false); }
    Context(boolean nativeCreature) throws Exception {
      int id = serial; serial += 2;
      player.setName("GenerationProbe" + id); player.setId(id);
      manager = player.getPlayerConversationManager();
      ai = new AICreatureDialogAI("generation-probe", player, null);
      if (nativeCreature) {
        body = new AICharacter(server); body.initialize(); body.newNetworkObject();
        partner = body.getOwnerState();
      } else {
        body = NativePlayerSaveFixture.allocate(AICharacter.class);
        partner = NativePlayerSaveFixture.allocate(AICharacterPlayer.class);
        NativePlayerSaveFixture.field(AIPlayer.class, partner, "creature", body);
        NativePlayerSaveFixture.field(AIPlayer.class, partner, "health", 100.0f);
        NativePlayerSaveFixture.field(AIPlayer.class, partner, "conversationStates",
          new it.unimi.dsi.fastutil.objects.Object2ObjectOpenHashMap<>());
        NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, body, "state", server);
      }
      body.setId(id + 1);
      server.getLocalAndRemoteObjectContainer().getLocalObjects().put(player.getId(), player);
      server.getLocalAndRemoteObjectContainer().getLocalObjects().put(body.getId(), body);
      NativePlayerSaveFixture.field(AICreatureDialogAI.class, ai, "converationPartner", partner);
      var machines = new HashMap<String,FiniteStateMachine<?>>();
      var program = new DialogProgram(manager, false, machines);
      waiting = new DialogTextState(ai, null, null, "waiting", 0);
      waiting.getStateData().addTransition(Transition.DIALOG_HOOK, waiting, -1, null);
      for (int code = 0; code < outcomes.length; code++) {
        outcomes[code] = new DialogTextState(ai, null, null, "outcome " + code, 0);
        waiting.getStateData().addTransition(Transition.DIALOG_HOOK, outcomes[code], code, null);
      }
      machine = new DialogStateMachine(ai, program, waiting);
      machines.put("default", machine); program.reinit(machines); ai.setCurrentProgram(program);
      conversation = new PlayerConversation(player, partner, manager);
      NativePlayerSaveFixture.field(PlayerConversation.class, conversation, "dialogAI", ai);
      NativePlayerSaveFixture.field(PlayerConversation.class, conversation, "currentState", waiting);
      NativePlayerSaveFixture.field(PlayerConversationManager.class, manager, "conversation", conversation);
    }
    void bind(DialogTextState state) throws Exception {
      var entry = new DialogTextEntryHook(lua.get("probeStart").checkfunction(),
        new Object[]{100,500},"NONE","NONE",null,null,new SimpleBindings());
      NativePlayerSaveFixture.field(DialogTextState.class,state,"hook",entry);
      if (neutral) {
        lua.get("_npcWaitBindState").call(CoerceJavaToLua.coerce(state), lua.get("probeNeutralStart"));
        Field hookField = DialogTextState.class.getDeclaredField("hook"); hookField.setAccessible(true);
        Class<?> actual = hookField.get(state).getClass();
        if (admittedEntryClass == null) admittedEntryClass = actual;
        Assert.assertSame("fresh environments must reuse the single engine adapter class", admittedEntryClass, actual);
        Assert.assertSame(DialogTextEntryHook.class.getClassLoader(), actual.getClassLoader());
      }
    }
    void start() throws Exception {
      bind(waiting);
      Assert.assertTrue(waiting.isNewState());
      machine.update();
      generation = lua.get("probeLastGeneration").checkjstring();
      Assert.assertSame(waiting, ai.getStateCurrent());
      Assert.assertFalse("real FSM clears pending self-entry flag", waiting.isNewState());
      Assert.assertEquals(1, queue(ai).size());
    }
    void tick() throws Exception { ai.updateOnActive(TIMER); }
    void expect(int code) throws Exception {
      Assert.assertSame(outcomes[code], ai.getStateCurrent());
      Assert.assertEquals(0, queue(ai).size());
      Assert.assertEquals(code, receipt(generation).get("code").checkint());
      Assert.assertEquals("confirmed", receipt(generation).get("navigation").checkjstring());
    }
    LuaValue inspect() { return lua.get("_npcWaitInspect").call(CoerceJavaToLua.coerce(ai)); }
    LuaValue receipt(String token) { return inspect().get("receipts").get(token); }
  }
  @SuppressWarnings("unchecked")
  private List<Object> queue(AICreatureDialogAI ai) throws Exception {
    Field field = AICreatureDialogAI.class.getDeclaredField("delayedFollowUpHooks");
    field.setAccessible(true); return (List<Object>) field.get(ai);
  }
  private void now(int value) { lua.set("probeNow", value); }
  private int evaluations() { return lua.get("probeEvaluations").checkint(); }
  /** Synthetic loaded membership, with real owner/sector checks on every native tick. */
  private Ship attachment() throws Exception {
    Ship value = NativePlayerSaveFixture.allocate(Ship.class);
    NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, value, "state", server);
    NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, value, "sectorId", 42);
    value.setId(serial++);
    server.getLocalAndRemoteObjectContainer().getLocalObjects().put(value.getId(), value);
    return value;
  }
  private boolean loseOwner(Context context, Ship affinity,
      it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<Sector> sectors, String mutation) throws Exception {
    switch (mutation) {
      case "player-removed": server.getLocalAndRemoteObjectContainer().getLocalObjects().remove(context.player.getId()); break;
      case "player-replaced":
        PlayerState replacement = new PlayerState(server); replacement.setId(context.player.getId());
        server.getLocalAndRemoteObjectContainer().getLocalObjects().put(replacement.getId(), replacement); break;
      case "body-replaced":
        AICharacter newBody = NativePlayerSaveFixture.allocate(AICharacter.class); newBody.setId(context.body.getId());
        server.getLocalAndRemoteObjectContainer().getLocalObjects().put(newBody.getId(), newBody); break;
      case "body-volatile": context.body.setMarkedForDeleteVolatile(true); break;
      // Permanent cleanup traverses a complete native Sector. This bounded
      // membership fixture qualifies the flag guard, not that cleanup workflow.
      case "body-permanent": NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, context.body, "markedForPermanentDelete", true); break;
      case "affinity-cleared": NativePlayerSaveFixture.field(AICreature.class, context.body, "affinity", null); break;
      case "affinity-changed": NativePlayerSaveFixture.field(AICreature.class, context.body, "affinity", attachment()); break;
      case "affinity-removed": server.getLocalAndRemoteObjectContainer().getLocalObjects().remove(affinity.getId()); break;
      case "affinity-replaced":
        Ship newAffinity = attachment(); newAffinity.setId(affinity.getId());
        server.getLocalAndRemoteObjectContainer().getLocalObjects().put(affinity.getId(), newAffinity); break;
      case "affinity-volatile": affinity.setMarkedForDeleteVolatile(true); break;
      case "affinity-permanent": NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, affinity, "markedForPermanentDelete", true); break;
      case "sector-unloaded": sectors.remove(42); break;
      default: return false;
    }
    return true;
  }
  private void verifyOwnerLossMatrix() throws Exception {
    Universe universe = NativePlayerSaveFixture.allocate(Universe.class);
    var sectors = new it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<Sector>();
    NativePlayerSaveFixture.field(Universe.class, universe, "sectors", sectors);
    NativePlayerSaveFixture.field(GameServerState.class, server, "universe", universe);
    lua.set("probeValue", LuaValue.FALSE); now(0);
    for (String mutation : new String[]{"player-removed", "player-replaced", "body-replaced", "body-volatile",
        "body-permanent", "affinity-cleared", "affinity-changed", "affinity-removed", "affinity-replaced",
        "affinity-volatile", "affinity-permanent", "sector-unloaded"}) {
      sectors.put(42, NativePlayerSaveFixture.allocate(Sector.class));
      Context context = new Context(); Ship affinity = attachment();
      NativePlayerSaveFixture.field(AICreature.class, context.body, "affinity", affinity);
      context.start(); context.tick();
      Assert.assertSame(context.waiting, context.ai.getStateCurrent());
      Assert.assertEquals(1, queue(context.ai).size());
      int observed = evaluations();
      context.partner.setConversationState(context.player, "lifecycle-progress-" + mutation);
      Assert.assertFalse(loseOwner(context, affinity, sectors, "unknown-mutation"));
      Assert.assertTrue(loseOwner(context, affinity, sectors, mutation));
      context.tick();
      Assert.assertEquals("owner checks precede the throttled observation: " + mutation, observed, evaluations());
      Assert.assertSame(context.waiting, context.ai.getStateCurrent());
      Assert.assertEquals("owner lifecycle must drain its callback: " + mutation, 0, queue(context.ai).size());
      Assert.assertEquals(0, context.inspect().get("pending").checkint());
      Assert.assertEquals(3, context.receipt(context.generation).get("code").checkint());
      Assert.assertEquals("owner-lost", context.receipt(context.generation).get("reason").checkjstring());
      Assert.assertEquals("suppressed", context.receipt(context.generation).get("navigation").checkjstring());
      Assert.assertEquals("lifecycle-progress-" + mutation, context.ai.getConversationState());
      System.out.println("GENERATION_OWNER_LOSS_" + mutation.toUpperCase(java.util.Locale.ROOT).replace('-', '_') + "_CONFIRMED");
    }
    // A new attachment after a nil-affinity registration cannot be adopted either.
    Context gainedAffinity = new Context(); gainedAffinity.start();
    NativePlayerSaveFixture.field(AICreature.class, gainedAffinity.body, "affinity", attachment());
    gainedAffinity.tick();
    Assert.assertEquals(3, gainedAffinity.receipt(gainedAffinity.generation).get("code").checkint());
    Assert.assertEquals("suppressed", gainedAffinity.receipt(gainedAffinity.generation).get("navigation").checkjstring());
    Assert.assertEquals(0, queue(gainedAffinity.ai).size());
    lua.set("probeValue", LuaValue.TRUE);
    System.out.println("GENERATION_ATTACHMENT_AND_SECTOR_LIFECYCLE_MATRIX_CONFIRMED");
  }
  private List<WeakReference<Object>> abandonedWaitReferences() throws Exception {
    Context abandoned = new Context(); abandoned.start();
    var references = List.of(new WeakReference<Object>(abandoned.ai), new WeakReference<Object>(abandoned.waiting),
      new WeakReference<Object>(abandoned.partner), new WeakReference<Object>(queue(abandoned.ai).get(0)));
    abandoned.manager.removeConversation();
    server.getLocalAndRemoteObjectContainer().getLocalObjects().remove(abandoned.player.getId());
    server.getLocalAndRemoteObjectContainer().getLocalObjects().remove(abandoned.body.getId());
    return references;
  }
  private List<WeakReference<Object>> abandonedCompiledWaitReferences(String source) throws Exception {
    // Each real DialogSystem.load evaluates a fresh script environment. LuaJ's
    // strong class cache must not grow a new adapter class/loader per load.
    var bindings = new SimpleBindings();
    var engine = (Compilable) new ScriptEngineManager().getEngineByName("luaj");
    engine.compile(source).eval(bindings);
    Context abandoned = new Context(); abandoned.player.setCredits(0);
    var created = ((LuaValue) bindings.get("create")).call(CoerceJavaToLua.coerce(abandoned.ai),
      CoerceJavaToLua.coerce(bindings));
    var system = (DialogSystem) CoerceLuaToJava.coerce(created, DialogSystem.class);
    var root = (DialogTextState) system.getDirectStates().get("authored-wait");
    var machines = new HashMap<String,FiniteStateMachine<?>>();
    var program = new DialogProgram(abandoned.manager, false, machines);
    var machine = new DialogStateMachine(abandoned.ai, program, system.getFromState());
    machines.put("default", machine); program.reinit(machines); abandoned.ai.setCurrentProgram(program);
    machine.update(); machine.update(); machine.update();
    Assert.assertSame(root, abandoned.ai.getStateCurrent());
    Assert.assertEquals(1, queue(abandoned.ai).size());
    abandoned.tick(); Assert.assertSame(root, abandoned.ai.getStateCurrent());
    Assert.assertEquals(1, queue(abandoned.ai).size());
    Field hookField = DialogTextState.class.getDeclaredField("hook"); hookField.setAccessible(true);
    Object hook = hookField.get(root);
    Assert.assertNotSame(DialogTextEntryHook.class, hook.getClass());
    Assert.assertSame("fresh environments must reuse the single engine adapter class", admittedEntryClass, hook.getClass());
    var references = List.of(new WeakReference<Object>(abandoned.ai), new WeakReference<Object>(root),
      new WeakReference<Object>(hook), new WeakReference<Object>(bindings),
      new WeakReference<Object>(queue(abandoned.ai).get(0)));
    abandoned.manager.removeConversation();
    server.getLocalAndRemoteObjectContainer().getLocalObjects().remove(abandoned.player.getId());
    server.getLocalAndRemoteObjectContainer().getLocalObjects().remove(abandoned.body.getId());
    return references;
  }
  public static void main(String[] args) throws Exception {
    new NativeBoundedWaitFixture().verify(args);
  }
  /** Native damage/destroy/removal APIs with synthetic loaded membership, not live cleanup. */
  private void verifyNativeDeath() throws Exception {
    lua.set("probeValue", LuaValue.FALSE); now(0);
    Files.createDirectories(Path.of("data/textures/block/lifecycle-fixture"));
    Context dying = new Context(true); Ship affinity = attachment();
    NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, affinity, "attachedAffinity",
      new it.unimi.dsi.fastutil.objects.ObjectOpenHashSet<>());
    NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, dying.body, "sectorId", 42);
    Universe universe = NativePlayerSaveFixture.allocate(Universe.class);
    Sector sector = NativePlayerSaveFixture.allocate(Sector.class); sector.setId(42);
    sector.pos = new org.schema.common.util.linAlg.Vector3i(0, 0, 0);
    NativePlayerSaveFixture.field(Sector.class, sector, "state", server);
    NativePlayerSaveFixture.field(Sector.class, sector, "entities", new it.unimi.dsi.fastutil.objects.ObjectOpenHashSet<>());
    NativePlayerSaveFixture.field(GameServerController.class, server.getController(), "sectorListeners",
      new it.unimi.dsi.fastutil.objects.ObjectArrayList<>());
    var sectors = new it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<Sector>(); sectors.put(42, sector);
    NativePlayerSaveFixture.field(Universe.class, universe, "sectors", sectors);
    NativePlayerSaveFixture.field(GameServerState.class, server, "universe", universe);
    sector.addEntity(dying.body); sector.addEntity(affinity);
    dying.body.setAffinity(affinity);
    dying.start(); dying.tick();
    int observed = evaluations();
    dying.partner.setConversationState(dying.player, "native-death-progress");
    Assert.assertEquals("the real character owner starts with native health", 300.0f, dying.partner.getHealth(), 0.0f);
    dying.partner.damage(lua.get("probeDamage").tofloat(), dying.body, sector);
    Assert.assertTrue("native damage must actually kill the NPC", dying.partner.getHealth() <= 0);
    Assert.assertTrue(dying.body.isMarkedForPermanentDelete());
    Assert.assertTrue(dying.body.isMarkedForDeleteVolatile());
    Assert.assertFalse("native destroy must remove the NPC from its actual Sector", sector.getEntities().contains(dying.body));
    Assert.assertTrue("native destroy must not remove another attachment", sector.getEntities().contains(affinity));
    Assert.assertSame("permanent mark is not completed network disappearance", dying.body,
      server.getLocalAndRemoteObjectContainer().getLocalObjects().get(dying.body.getId()));
    dying.tick();
    Assert.assertEquals("native death must cancel without another observation", observed, evaluations());
    Assert.assertEquals(0, queue(dying.ai).size());
    Assert.assertEquals(0, dying.inspect().get("pending").checkint());
    Assert.assertEquals(3, dying.receipt(dying.generation).get("code").checkint());
    Assert.assertEquals("suppressed", dying.receipt(dying.generation).get("navigation").checkjstring());
    Assert.assertSame(dying.waiting, dying.ai.getStateCurrent());
    Assert.assertEquals("native-death-progress", dying.ai.getConversationState());
    System.out.println("GENERATION_NATIVE_DAMAGE_DESTROY_AND_SECTOR_REMOVAL_CONFIRMED");
  }
  /** Real server-side Goodbye selection and manager tick, not client/socket delivery. */
  private void verifyGoodbyeSelection() throws Exception {
    lua.set("probeValue", LuaValue.FALSE); now(0);
    Context closed = new Context(true); closed.start();
    closed.player.newNetworkObject(); closed.player.getNetworkObject().init();
    closed.player.getNetworkObject().addObserversForFields();
    var answers = closed.waiting.getAwnsers();
    Assert.assertEquals("a wait exposes exactly its native Goodbye choice", 1, answers.length);
    NativePlayerSaveFixture.field(PlayerConversation.class, closed.conversation, "answers", answers);
    closed.conversation.handleClientSelect(answers.length - 1);
    Assert.assertEquals(1, closed.player.getNetworkObject().converationBuffer.size());
    Assert.assertTrue(closed.player.getNetworkObject().converationBuffer.get(0).get()
      instanceof org.schema.game.common.data.player.dialog.conversation.ConversationUpdateServerEnd);
    Assert.assertTrue("native Goodbye must preserve the server conversation", closed.manager.isConverationPartner(closed.partner));
    int observed = evaluations(); now(100);
    closed.manager.updateOnActive(TIMER);
    Assert.assertEquals("native Goodbye notification must not stop manager polling", observed + 1, evaluations());
    Assert.assertEquals(1, queue(closed.ai).size());
    Assert.assertSame(closed.waiting, closed.ai.getStateCurrent());
    now(200); lua.set("probeValue", LuaValue.TRUE); closed.manager.updateOnActive(TIMER);
    closed.expect(0);
    var serialized = new java.io.ByteArrayOutputStream();
    closed.conversation.serialize(new java.io.DataOutputStream(serialized));
    var presentation = new java.io.DataInputStream(new java.io.ByteArrayInputStream(serialized.toByteArray()));
    Assert.assertEquals("Conversation with " + closed.partner.getName(), presentation.readUTF());
    Assert.assertEquals("outcome 0", closed.conversation.getFormatedMessage());
    Assert.assertEquals("Goodbye and the completed-state presentation update must both be sent", 2,
      closed.player.getNetworkObject().converationBuffer.size());
    System.out.println("GENERATION_NATIVE_GOODBYE_SELECTION_AND_MANAGER_POLLING_CONFIRMED");
  }
  @SuppressWarnings("removal")
  private void verifyReflectionDenial(LuaValue[] invocation) throws Exception {
    var policy = new FieldAccessDenial();
    policy.checkPermission(new RuntimePermission("accessDeclaredMembers"));
    policy.checkPermission(new java.lang.reflect.ReflectPermission("newProxyInPackage.npcc"));
    var unrelatedMethod = FieldAccessDenial.class.getDeclaredMethod("checkPermission", java.security.Permission.class);
    System.setSecurityManager(policy);
    try {
      unrelatedMethod.setAccessible(true);
      Assert.assertEquals("unrelated method access must remain allowed", 0, policy.denials);
      Assert.assertEquals("real field permission denial must refuse registration", 2,
        lua.get("_npcWaitStart").invoke(invocation).arg1().checkint());
      Assert.assertTrue("the JVM must actually deny a Field access request", policy.denials > 0);
    } finally {
      System.setSecurityManager(null);
    }
    System.out.println("GENERATION_REAL_JVM_FIELD_PERMISSION_DENIAL_CONFIRMED");
  }
  private void verify(String[] args) throws Exception {
    // Synthetic scene bootstrap only: use the installed English metadata rather
    // than test titles or a modified pack. The installed defaultPack's escaped
    // originals fail its own loader with assertions enabled; keep -ea unchanged.
    for (var field : org.schema.schine.common.language.Lng.class.getFields()) {
      var language = field.getAnnotation(org.schema.schine.common.language.LanguageVar.class);
      if (language != null) field.set(null, language.original().replace("\\n", "\n").replace("\\\"", "\""));
    }
    org.schema.schine.common.language.Lng.createMap();
    lua = JsePlatform.standardGlobals(); lua.load(Files.readString(Path.of(args[0]))).call();
    var admissionLoader = new AdmissionClassLoader(getClass().getClassLoader());
    Assert.assertSame(String.class, admissionLoader.loadClass("java.lang.String"));
    var rejectedDependency = lua.load("return function(l) return pcall(function() return l:loadClass('net.bytebuddy.implementation.MethodCall') end) end")
      .call().invoke(CoerceJavaToLua.coerce(admissionLoader));
    Assert.assertFalse(rejectedDependency.arg1().checkboolean());
    Assert.assertTrue(rejectedDependency.arg(2).tojstring().contains("java.lang.ClassNotFoundException"));
    admissionLoader.close();
    var category = new org.schema.game.common.data.element.ElementCategory("probe", null);
    var item = new org.schema.game.common.data.element.ElementInformation((short)424,"probe item",category,new short[6]);
    org.schema.game.common.data.element.ElementKeyMap.initElements(java.util.Collections.singletonList(item),category);
    try (Connection metadata = DriverManager.getConnection("jdbc:hsqldb:mem:generation_probe", "SA", "")) {
      server = NativePlayerSaveFixture.createState(metadata);
      NativePlayerSaveFixture.field(ServerState.class, server, "stateContainer", new NetworkStateContainer(false, server));
      if (args.length == 3 && args[2].equals("lifecycle")) {
        verifyNativeDeath(); verifyGoodbyeSelection();
        System.out.println("GENERATION_NATIVE_LIFECYCLE_PROBE_COMPLETE");
      } else if (args.length == 3) {
        Context refused = new Context();
        refused.partner.setConversationState(refused.player, "admission-progress");
        int before = evaluations();
        var invocation = new LuaValue[]{CoerceJavaToLua.coerce(refused.ai), LuaValue.valueOf("admission"),
          lua.get("probeObserve"), LuaValue.valueOf(100), LuaValue.valueOf(500), lua.get("probeClock")};
        if (args[2].equals("permission")) verifyReflectionDenial(invocation);
        else Assert.assertEquals("a mismatching native ABI must refuse registration", 2,
          lua.get("_npcWaitStart").invoke(invocation).arg1().checkint());
        Assert.assertEquals(0, queue(refused.ai).size());
        Assert.assertEquals(0, refused.inspect().get("pending").checkint());
        Assert.assertEquals(before, evaluations());
        Assert.assertEquals("admission-progress", refused.ai.getConversationState());
        System.out.println("GENERATION_ABI_ADMISSION_REFUSES_WITHOUT_QUEUE_OR_EFFECT_CONFIRMED");
        if (args[2].equals("permission")) {
          Assert.assertEquals("the unchanged invocation must register when permission is restored", -1,
            lua.get("_npcWaitStart").invoke(invocation).arg1().checkint());
          Assert.assertEquals(1, queue(refused.ai).size());
          Assert.assertEquals(1, refused.inspect().get("pending").checkint());
          Assert.assertEquals(before, evaluations());
          Assert.assertEquals("admission-progress", refused.ai.getConversationState());
          System.out.println("GENERATION_RESTORED_FIELD_PERMISSION_ADMITS_WITHOUT_REPLAYED_EFFECT_CONFIRMED");
        }
      } else {
      now(0); lua.set("probeValue", LuaValue.TRUE); Context entryState = new Context();
      entryState.neutral = false;
      entryState.partner.setConversationState(entryState.player, "owned-progress");
      entryState.start();
      Assert.assertEquals("ordinary native entry is not state-neutral", "NONE", entryState.partner.getConversationState(entryState.player));
      entryState.partner.setConversationState(entryState.player, "during-wait-progress");
      entryState.tick(); entryState.expect(0);
      var ordinaryCompletion = new DialogTextEntryHook(lua.get("_npcWaitComplete").checkfunction(),
        new Object[]{entryState.generation}, "NONE", "NONE", null, null, new SimpleBindings());
      ordinaryCompletion.handle(entryState.ai, true);
      Assert.assertEquals("ordinary native follow-up is not state-neutral", "NONE", entryState.partner.getConversationState(entryState.player));
      System.out.println("GENERATION_ENTRY_STATE_PRESERVATION_IS_UNQUALIFIED_CONFIRMED");
      now(0); Context neutralState = new Context();
      neutralState.partner.setConversationState(neutralState.player, "owned-progress");
      neutralState.start();
      Assert.assertEquals("neutral entry must preserve current progression", "owned-progress", neutralState.ai.getConversationState());
      neutralState.partner.setConversationState(neutralState.player, "during-wait-progress");
      neutralState.tick(); neutralState.expect(0);
      Assert.assertEquals("neutral completion must preserve changes while waiting", "during-wait-progress", neutralState.ai.getConversationState());
      System.out.println("GENERATION_NEUTRAL_ENTRY_AND_COMPLETION_PRESERVE_CURRENT_STATE_CONFIRMED");
      for (String mode : new String[]{"throw", "wrong-type", "fraction", "unknown-code", "negative-code"}) {
        Context failedEntry = new Context(); failedEntry.bind(failedEntry.waiting);
        failedEntry.partner.setConversationState(failedEntry.player, "entry-failure-progress");
        lua.set("probeEntryMode", mode); failedEntry.machine.update();
        Assert.assertSame(failedEntry.outcomes[2], failedEntry.ai.getStateCurrent());
        Assert.assertEquals(0, queue(failedEntry.ai).size());
        Assert.assertEquals("entry failure must not reset progression", "entry-failure-progress", failedEntry.ai.getConversationState());
      }
      lua.set("probeEntryMode", LuaValue.NIL);
      Assert.assertFalse(lua.get("pcall").invoke(LuaValue.varargsOf(new LuaValue[]{lua.get("_npcWaitBindState"),
        CoerceJavaToLua.coerce(neutralState.waiting), LuaValue.NIL})).arg1().checkboolean());
      Assert.assertFalse(lua.get("pcall").invoke(LuaValue.varargsOf(new LuaValue[]{lua.get("_npcWaitBindState"),
        CoerceJavaToLua.coerce(new VoidState(neutralState.ai)), lua.get("probeNeutralStart")})).arg1().checkboolean());
      var ownedHookField = DialogTextState.class.getDeclaredField("hook"); ownedHookField.setAccessible(true);
      var completedEntry = (DialogTextEntryHook) ownedHookField.get(neutralState.waiting);
      var protectedHandle = lua.load("return function(h,d,f) return pcall(function() h:handle(d,f) end) end").call();
      for (boolean followUp : new boolean[]{false, true}) {
        var rejectedHandle = protectedHandle.invoke(LuaValue.varargsOf(new LuaValue[]{CoerceJavaToLua.coerce(completedEntry),
          CoerceJavaToLua.coerce(neutralState.ai), LuaValue.valueOf(followUp)}));
        Assert.assertFalse("completed/retyped entries must not register again", rejectedHandle.arg1().checkboolean());
        Assert.assertTrue(rejectedHandle.arg(2).tojstring().contains("WAIT_ENTRY_INVOCATION_MISMATCH"));
      }
      Assert.assertEquals(0, queue(neutralState.ai).size());
      System.out.println("GENERATION_NEUTRAL_ENTRY_FAILURES_ARE_EXPLICIT_CONFIRMED");
      Context constructed = new Context();
      var factoryBindings = new SimpleBindings(); factoryBindings.put("probeNeutralStart", lua.get("probeNeutralStart"));
      var system = new DialogSystem(constructed.ai); var factory = system.getFactory(factoryBindings);
      var rootEntry = new TextEntry("factory wait", 0); rootEntry.setEntryMarking("factory-wait");
      var descriptor = new DialogTextEntryHookLua("probeNeutralStart"); rootEntry.setHook(descriptor);
      rootEntry.addReaction(descriptor, -1, rootEntry);
      for (int code = 0; code < 4; code++) rootEntry.addReaction(descriptor, code, new TextEntry("factory outcome " + code, 0));
      factory.setRootEntry(rootEntry); system.add(factory);
      var constructedState = (DialogTextState) factory.getDirectStates().get("factory-wait");
      lua.get("_npcWaitBindEntry").invoke(new LuaValue[]{CoerceJavaToLua.coerce(rootEntry),
        CoerceJavaToLua.coerce(factoryBindings), CoerceJavaToLua.coerce(descriptor)});
      var constructedMachines = new HashMap<String,FiniteStateMachine<?>>();
      var constructedProgram = new DialogProgram(constructed.manager, false, constructedMachines);
      var constructedMachine = new DialogStateMachine(constructed.ai, constructedProgram, constructedState);
      constructedMachines.put("default", constructedMachine); constructedProgram.reinit(constructedMachines);
      constructed.ai.setCurrentProgram(constructedProgram);
      constructed.partner.setConversationState(constructed.player, "factory-entry-progress");
      constructedMachine.update();
      Assert.assertSame(constructedState, constructed.ai.getStateCurrent());
      Assert.assertFalse(constructedState.isNewState()); Assert.assertEquals(1, queue(constructed.ai).size());
      Assert.assertEquals("factory-entry-progress", constructed.ai.getConversationState());
      var constructedTarget = constructedState.getStateData().getOutput(Transition.DIALOG_HOOK, 0);
      constructed.partner.setConversationState(constructed.player, "factory-wait-progress");
      constructed.tick();
      Assert.assertSame(constructedTarget, constructed.ai.getStateCurrent());
      Assert.assertEquals(0, queue(constructed.ai).size());
      Assert.assertEquals("factory-wait-progress", constructed.ai.getConversationState());
      System.out.println("GENERATION_REAL_FACTORY_ENTRY_AND_RESULT_ROUTES_CONFIRMED");
      var unsupportedOwner = new AICreatureDialogAI("unsupported", entryState.player, null) { };
      Assert.assertEquals(2, lua.get("_npcWaitStart").invoke(LuaValue.varargsOf(new LuaValue[]{CoerceJavaToLua.coerce(unsupportedOwner),
        LuaValue.valueOf("unsupported-owner"), lua.get("probeObserve"), LuaValue.valueOf(100), LuaValue.valueOf(500)})).arg1().checkint());
      Assert.assertEquals(0, queue(unsupportedOwner).size());
      System.out.println("GENERATION_UNQUALIFIED_OWNER_SUBCLASS_IS_REJECTED_CONFIRMED");
      lua.set("probeValue", LuaValue.FALSE);
      now(0); Context alice = new Context(), bob = new Context(); alice.start(); bob.start();
      int before = evaluations(); alice.tick(); alice.tick();
      Assert.assertEquals(before + 1, evaluations());
      Assert.assertEquals(1, queue(alice.ai).size());
      now(99); lua.set("probeValue", LuaValue.TRUE); alice.tick();
      Assert.assertEquals(before + 1, evaluations()); now(100); alice.tick(); alice.expect(0);
      Assert.assertSame(bob.waiting, bob.ai.getStateCurrent()); bob.tick(); bob.expect(0);
      System.out.println("GENERATION_REAL_FSM_INTERVAL_AND_TWO_ACTORS_CONFIRMED");

      now(0); lua.set("probeValue", LuaValue.FALSE); Context overlap = new Context(); overlap.start();
      String old = overlap.generation;
      DialogTextState second = overlap.outcomes[2];
      second.getStateData().addTransition(Transition.DIALOG_HOOK, second, -1, null);
      second.getStateData().addTransition(Transition.DIALOG_HOOK, overlap.outcomes[0], 0, null);
      overlap.bind(second); overlap.waiting.stateTransition(Transition.DIALOG_HOOK, 2);
      overlap.tick(); String fresh = lua.get("probeLastGeneration").checkjstring();
      Assert.assertFalse(old.equals(fresh));
      Assert.assertEquals(1, queue(overlap.ai).size());
      Assert.assertEquals(fresh, overlap.inspect().get("active").checkjstring());
      Assert.assertEquals(3, overlap.receipt(old).get("code").checkint());
      Assert.assertEquals("suppressed", overlap.receipt(old).get("navigation").checkjstring());
      lua.set("probeValue", LuaValue.TRUE); overlap.tick();
      Assert.assertSame(overlap.outcomes[0], overlap.ai.getStateCurrent());
      Assert.assertEquals(0, queue(overlap.ai).size());
      Assert.assertEquals("confirmed", overlap.receipt(fresh).get("navigation").checkjstring());
      System.out.println("GENERATION_NEXT_WAIT_NOT_STRANDED_CONFIRMED");

      now(0); lua.set("probeValue", LuaValue.FALSE); Context reentered = new Context(); reentered.start(); old = reentered.generation;
      reentered.outcomes[2].getStateData().addTransition(Transition.DIALOG_HOOK, reentered.waiting, 7, null);
      reentered.waiting.stateTransition(Transition.DIALOG_HOOK, 2);
      reentered.outcomes[2].stateTransition(Transition.DIALOG_HOOK, 7);
      reentered.tick(); fresh = lua.get("probeLastGeneration").checkjstring();
      Assert.assertFalse(old.equals(fresh)); Assert.assertEquals(1, queue(reentered.ai).size());
      Assert.assertEquals(3, reentered.receipt(old).get("code").checkint());
      lua.set("probeValue", LuaValue.TRUE); reentered.generation = fresh; reentered.tick(); reentered.expect(0);
      System.out.println("GENERATION_SAME_STATE_REENTRY_NOT_ADOPTED_CONFIRMED");

      now(0); Context broken = new Context(); broken.start();
      NativePlayerSaveFixture.field(ServerState.class, server, "stateContainer", null);
      before = evaluations(); broken.tick();
      Assert.assertEquals(0, queue(broken.ai).size()); Assert.assertSame(broken.waiting, broken.ai.getStateCurrent());
      Assert.assertEquals(2, broken.receipt(broken.generation).get("code").checkint());
      Assert.assertEquals("owner-error", broken.receipt(broken.generation).get("reason").checkjstring());
      Assert.assertEquals(before, evaluations());
      NativePlayerSaveFixture.field(ServerState.class, server, "stateContainer", new NetworkStateContainer(false, server));
      System.out.println("GENERATION_OWNER_EXCEPTION_DRAINS_FIFO_HEAD_CONFIRMED");

      now(0); Context cancelled = new Context(); cancelled.start();
      Assert.assertTrue(lua.get("_npcWaitCancel").call(CoerceJavaToLua.coerce(cancelled.ai)).checkboolean());
      cancelled.tick(); cancelled.expect(3);
      for (String mode : new String[]{"throw", "wrong-type"}) {
        now(0); lua.set("probeMode", mode); Context failed = new Context(); failed.start(); failed.tick(); failed.expect(2);
      }
      lua.set("probeMode", "normal"); now(0); Context timeout = new Context(); timeout.start();
      before = evaluations(); now(500); timeout.tick(); timeout.expect(1); Assert.assertEquals(before, evaluations());
      System.out.println("GENERATION_BOOLEAN_TIMEOUT_AND_CANCELLATION_CONFIRMED");

      now(0); Context disconnected = new Context(); disconnected.start(); disconnected.player.setMarkedForDeleteVolatile(true);
      before = evaluations(); disconnected.tick();
      Assert.assertSame(disconnected.waiting, disconnected.ai.getStateCurrent());
      Assert.assertEquals(0, queue(disconnected.ai).size()); Assert.assertEquals(before, evaluations());
      Assert.assertEquals(3, disconnected.receipt(disconnected.generation).get("code").checkint());
      Context disappeared = new Context(); disappeared.start(); server.getLocalAndRemoteObjectContainer().getLocalObjects().remove(disappeared.body.getId());
      disappeared.tick(); Assert.assertEquals(0, queue(disappeared.ai).size());
      Assert.assertEquals(3, disappeared.receipt(disappeared.generation).get("code").checkint());
      Context dead = new Context(); dead.start(); NativePlayerSaveFixture.field(AIPlayer.class, dead.partner, "health", 0.0f);
      dead.tick(); Assert.assertEquals(0, queue(dead.ai).size()); Assert.assertEquals(3, dead.receipt(dead.generation).get("code").checkint());
      for (float invalidHealth : new float[]{Float.NaN, Float.POSITIVE_INFINITY}) {
        Context corruptedHealth = new Context(); corruptedHealth.start();
        NativePlayerSaveFixture.field(AIPlayer.class, corruptedHealth.partner, "health", invalidHealth);
        corruptedHealth.tick(); Assert.assertEquals(0, queue(corruptedHealth.ai).size());
        Assert.assertEquals(2, corruptedHealth.receipt(corruptedHealth.generation).get("code").checkint());
        Assert.assertEquals("suppressed", corruptedHealth.receipt(corruptedHealth.generation).get("navigation").checkjstring());
      }
      System.out.println("GENERATION_LOGOUT_MARK_DEATH_AND_BODY_REMOVAL_GUARDS_CONFIRMED");

      Context routeError = new Context(); routeError.start();
      routeError.waiting.getStateData().getTransitions().remove(Transition.DIALOG_HOOK.ordinal() * 10000);
      routeError.tick();
      Assert.assertEquals(0, queue(routeError.ai).size());
      Assert.assertEquals(0, routeError.receipt(routeError.generation).get("code").checkint());
      Assert.assertEquals("failed", routeError.receipt(routeError.generation).get("navigation").checkjstring());
      System.out.println("GENERATION_TERMINAL_RECEIPT_SURVIVES_MISSING_NATIVE_ROUTE_CONFIRMED");

      now(0); lua.set("probeValue", LuaValue.FALSE); Context replay = new Context(); replay.start();
      Object retiredCallback = queue(replay.ai).get(0);
      String retiredGeneration = replay.generation;
      var replayArgs = new LuaValue[]{CoerceJavaToLua.coerce(replay.ai), LuaValue.valueOf(replay.generation),
        lua.get("probeObserve"), LuaValue.valueOf(100), LuaValue.valueOf(500), lua.get("probeClock")};
      Assert.assertEquals(-1, lua.get("_npcWaitStart").invoke(replayArgs).arg1().checkint());
      Assert.assertEquals(1, queue(replay.ai).size());
      Assert.assertEquals(0, lua.get("_npcWaitComplete").call(CoerceJavaToLua.coerce(replay.ai), LuaValue.valueOf(replay.generation)).checkint());
      Assert.assertEquals(1, queue(replay.ai).size());
      lua.set("probeValue", LuaValue.TRUE); replay.tick(); replay.expect(0);
      before = evaluations();
      Assert.assertFalse(lua.get("_npcWaitPoll").call(CoerceJavaToLua.coerce(replay.ai), LuaValue.valueOf(replay.generation)).checkboolean());
      Assert.assertEquals(0, lua.get("_npcWaitComplete").call(CoerceJavaToLua.coerce(replay.ai), LuaValue.valueOf(replay.generation)).checkint());
      Assert.assertEquals(2, lua.get("_npcWaitStart").invoke(replayArgs).arg1().checkint());
      Assert.assertFalse(lua.get("_npcWaitCancel").call(CoerceJavaToLua.coerce(replay.ai)).checkboolean());
      Assert.assertEquals(before, evaluations());
      Assert.assertEquals(1, replay.inspect().get("receiptOrder").length());
      var alteredInspection = replay.inspect();
      alteredInspection.get("receipts").get(replay.generation).set("code", LuaValue.valueOf(99));
      alteredInspection.get("receiptOrder").set(1, LuaValue.NIL);
      Assert.assertEquals(0, replay.receipt(replay.generation).get("code").checkint());
      Assert.assertEquals(1, replay.inspect().get("receiptOrder").length());
      System.out.println("GENERATION_REGISTRATION_AND_TERMINAL_REPLAY_ARE_INERT_CONFIRMED");

      replay.machine.reset(); lua.set("probeValue", LuaValue.FALSE); replay.start();
      queue(replay.ai).add(0, retiredCallback);
      replay.partner.setConversationState(replay.player, "retired-callback-progress");
      before = evaluations(); replay.tick();
      Assert.assertEquals("retired native callback must preserve replacement progression", "retired-callback-progress",
        replay.ai.getConversationState());
      Assert.assertSame(replay.waiting, replay.ai.getStateCurrent());
      Assert.assertEquals(before, evaluations()); Assert.assertEquals(1, queue(replay.ai).size());
      Assert.assertNotSame(retiredCallback, queue(replay.ai).get(0));
      Assert.assertEquals(1, replay.inspect().get("pending").checkint());
      Assert.assertEquals(0, replay.receipt(retiredGeneration).get("code").checkint());
      lua.set("probeValue", LuaValue.TRUE); replay.tick(); replay.expect(0);
      System.out.println("GENERATION_RETIRED_NATIVE_CALLBACK_IS_INERT_AND_DRAINS_ONLY_ITSELF_CONFIRMED");

      now(0); lua.set("probeValue", LuaValue.FALSE); Context capacity = new Context(); capacity.start();
      for (int i = 1; i < 64; i++) {
        var argsForJob = new LuaValue[]{CoerceJavaToLua.coerce(capacity.ai), LuaValue.valueOf("capacity-" + i),
          lua.get("probeObserve"), LuaValue.valueOf(100), LuaValue.valueOf(500), lua.get("probeClock")};
        Assert.assertEquals(-1, lua.get("_npcWaitStart").invoke(argsForJob).arg1().checkint());
      }
      var overCapacity = new LuaValue[]{CoerceJavaToLua.coerce(capacity.ai), LuaValue.valueOf("over-capacity"),
        lua.get("probeObserve"), LuaValue.valueOf(100), LuaValue.valueOf(500), lua.get("probeClock")};
      Assert.assertEquals(2, lua.get("_npcWaitStart").invoke(overCapacity).arg1().checkint());
      Assert.assertEquals(64, queue(capacity.ai).size());
      Assert.assertEquals(64, capacity.inspect().get("pending").checkint());
      Assert.assertEquals("capacity-63", capacity.inspect().get("active").checkjstring());
      before = evaluations();
      for (int i = 1; i < 64; i++) capacity.tick();
      Assert.assertEquals(before, evaluations()); Assert.assertEquals(1, queue(capacity.ai).size());
      lua.set("probeValue", LuaValue.TRUE); capacity.tick();
      Assert.assertSame(capacity.outcomes[0], capacity.ai.getStateCurrent());
      Assert.assertEquals(0, queue(capacity.ai).size());
      Assert.assertEquals(0, capacity.inspect().get("pending").checkint());
      Assert.assertEquals(32, capacity.inspect().get("receiptOrder").length());
      Assert.assertTrue(capacity.receipt(capacity.generation).isnil());
      Assert.assertEquals("confirmed", capacity.receipt("capacity-63").get("navigation").checkjstring());
      System.out.println("GENERATION_PENDING_AND_RECEIPT_RETENTION_ARE_BOUNDED_CONFIRMED");

      now(0); Context notified = new Context(); notified.start();
      notified.player.newNetworkObject();
      notified.player.getNetworkObject().init();
      notified.player.getNetworkObject().addObserversForFields();
      notified.manager.cancelCurrentConversationOnServer();
      Assert.assertEquals(1, notified.player.getNetworkObject().converationBuffer.size());
      Assert.assertTrue(notified.manager.isConverationPartner(notified.partner));
      notified.tick(); notified.expect(0);
      Context detached = new Context(); detached.start(); detached.manager.removeConversation();
      detached.manager.updateOnActive(TIMER); Assert.assertEquals(1, queue(detached.ai).size());
      before = evaluations(); detached.tick();
      Assert.assertEquals(before, evaluations()); Assert.assertEquals(0, queue(detached.ai).size());
      Assert.assertEquals(3, detached.receipt(detached.generation).get("code").checkint());
      Assert.assertEquals("suppressed", detached.receipt(detached.generation).get("navigation").checkjstring());
      System.out.println("GENERATION_NOTIFICATION_IS_NOT_DETACHMENT_OR_CANCELLATION_CONFIRMED");
      Context replacedConversation = new Context(); replacedConversation.start();
      var replacement = new PlayerConversation(replacedConversation.player, replacedConversation.partner, replacedConversation.manager);
      NativePlayerSaveFixture.field(PlayerConversationManager.class, replacedConversation.manager, "conversation", replacement);
      Assert.assertTrue("public partner-only check cannot distinguish invocation", replacedConversation.manager.isConverationPartner(replacedConversation.partner));
      replacedConversation.partner.setConversationState(replacedConversation.player, "replacement-progress");
      before = evaluations(); replacedConversation.tick();
      Assert.assertEquals(before, evaluations()); Assert.assertEquals(0, queue(replacedConversation.ai).size());
      Assert.assertSame(replacedConversation.waiting, replacedConversation.ai.getStateCurrent());
      Assert.assertEquals(3, replacedConversation.receipt(replacedConversation.generation).get("code").checkint());
      Assert.assertEquals("suppressed", replacedConversation.receipt(replacedConversation.generation).get("navigation").checkjstring());
      Assert.assertEquals("stale native follow-up must not reset replacement progression", "replacement-progress",
        replacedConversation.partner.getConversationState(replacedConversation.player));
      System.out.println("GENERATION_SAME_NPC_DIFFERENT_CONVERSATION_IS_NOT_ADOPTED_CONFIRMED");
      lua.set("probeUseNativeClock", LuaValue.TRUE);
      Context nativeClock = new Context(); nativeClock.start();
      nativeClock.tick(); nativeClock.expect(0);
      lua.set("probeUseNativeClock", LuaValue.FALSE);
      System.out.println("GENERATION_NATIVE_MONOTONIC_CLOCK_CALLBACK_CONFIRMED");
      // Match DialogSystem.load's Compilable/SimpleBindings/function call path.
      var compiledBindings = new SimpleBindings();
      var scriptEngine = (Compilable) new ScriptEngineManager().getEngineByName("luaj");
      scriptEngine.compile(Files.readString(Path.of(args[1]))).eval(compiledBindings);
      for (int index = 0; index < 2; index++) {
        Context compiled = new Context(); compiled.player.setCredits(100);
        var created = ((LuaValue) compiledBindings.get("create")).call(CoerceJavaToLua.coerce(compiled.ai),
          CoerceJavaToLua.coerce(compiledBindings));
        var compiledSystem = (DialogSystem) CoerceLuaToJava.coerce(created, DialogSystem.class);
        var compiledRoot = (DialogTextState) compiledSystem.getDirectStates().get("authored-wait");
        Assert.assertNotNull(compiledRoot);
        var compiledMachines = new HashMap<String,FiniteStateMachine<?>>();
        var compiledProgram = new DialogProgram(compiled.manager, false, compiledMachines);
        var compiledMachine = new DialogStateMachine(compiled.ai, compiledProgram, compiledSystem.getFromState());
        compiledMachines.put("default", compiledMachine); compiledProgram.reinit(compiledMachines);
        compiled.ai.setCurrentProgram(compiledProgram);
        compiled.partner.setConversationState(compiled.player, "compiled-entry-progress");
        compiledMachine.update();
        Assert.assertNotSame(compiledSystem.getFromState(), compiled.ai.getStateCurrent());
        Assert.assertTrue(compiled.ai.getStateCurrent() instanceof VoidState);
        Assert.assertEquals(0, queue(compiled.ai).size());
        compiledMachine.update();
        Assert.assertSame(compiledRoot, compiled.ai.getStateCurrent()); Assert.assertTrue(compiledRoot.isNewState());
        Assert.assertEquals(0, queue(compiled.ai).size());
        compiledMachine.update();
        Assert.assertSame(compiledRoot, compiled.ai.getStateCurrent()); Assert.assertFalse(compiledRoot.isNewState());
        Assert.assertEquals(1, queue(compiled.ai).size());
        Assert.assertEquals("compiled-entry-progress", compiled.ai.getConversationState());
        compiled.partner.setConversationState(compiled.player, "compiled-completion-progress");
        compiled.tick();
        Assert.assertSame(compiledSystem.getDirectStates().get("authored-outcome-0"), compiled.ai.getStateCurrent());
        Assert.assertEquals(0, queue(compiled.ai).size());
        Assert.assertEquals("compiled-completion-progress", compiled.ai.getConversationState());
      }
      System.out.println("GENERATION_PUBLIC_COMPILER_SCRIPT_ENGINE_ENTRY_AND_COMPLETION_CONFIRMED");
      verifyOwnerLossMatrix();
      lua.set("probeValue", LuaValue.FALSE);
      Context retainedControl = new Context(); retainedControl.start();
      var baselineOwners = lua.get("probeOwnerCount").call().checkint();
      var abandoned = new ArrayList<WeakReference<Object>>();
      for (int index = 0; index < 12; index++) abandoned.addAll(abandonedWaitReferences());
      // GC may run during setup; exact weak-map occupancy before an explicit GC
      // is not a contract. Collection is proved by every weak target below and
      // independently rejected with a strong-owner registry mutation.
      Assert.assertEquals("owner registry cannot gain unrelated entries", 0,
        Math.max(0, lua.get("probeOwnerCount").call().checkint() - baselineOwners - 12));
      var abandonedScripts = new ArrayList<WeakReference<Object>>();
      for (int index = 0; index < 3; index++) abandonedScripts.addAll(abandonedCompiledWaitReferences(Files.readString(Path.of(args[1]))));
      for (int attempt = 0; attempt < 20; attempt++) { System.gc(); Thread.sleep(20); }
      for (var reference : abandoned) Assert.assertNull("abandoned waits must not be retained by registry or handler", reference.get());
      for (var reference : abandonedScripts) Assert.assertNull("abandoned compiled script and handler must be collectible", reference.get());
      Assert.assertEquals("collected owners must disappear from the registry", 0,
        Math.max(0, lua.get("probeOwnerCount").call().checkint() - baselineOwners));
      Assert.assertEquals(1, retainedControl.inspect().get("pending").checkint());
      Assert.assertEquals(1, queue(retainedControl.ai).size());
      retainedControl.tick(); Assert.assertSame(retainedControl.waiting, retainedControl.ai.getStateCurrent());
      System.out.println("GENERATION_ABANDONED_OWNER_STATE_AND_CALLBACK_ARE_COLLECTIBLE_CONFIRMED");
      System.out.println("GENERATION_ABANDONED_COMPILED_SCRIPT_AND_HANDLER_ARE_COLLECTIBLE_WITH_ONE_ENGINE_CLASS_CONFIRMED");
      System.out.println("GENERATION_WAIT_PROBE_COMPLETE");
      }
    }
  }
}
