import java.lang.ref.Reference;
import java.lang.ref.WeakReference;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.TreeMap;
import java.util.Set;
import javax.script.Compilable;
import javax.script.ScriptEngineManager;
import javax.script.SimpleBindings;
import org.junit.Assert;
import org.luaj.vm2.LuaClosure;
import org.luaj.vm2.LuaFunction;
import org.luaj.vm2.Varargs;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.CoerceLuaToJava;
import org.schema.game.common.data.player.dialog.AICreatureDialogAI;
import org.schema.game.common.data.player.dialog.DialogStateMachine;
import org.schema.game.common.data.player.dialog.DialogSystem;
import org.schema.game.common.data.player.dialog.DialogTextEntryHook;
import org.schema.game.common.data.player.dialog.DialogTextState;
import org.schema.schine.ai.stateMachines.FSMStateData;
import org.schema.schine.ai.stateMachines.State;
import org.schema.schine.ai.stateMachines.Transition;

/**
 * Original isolated scale probe. The generated script, LuaJ engine, dialogue graph
 * and machine are real. NativeHookFixture supplies a synthetic AI without a world.
 * The independent input rows specify every visible node, answer and reaction.
 */
public final class NativeScaleFixture {
  private static final Set<Integer> NAVIGATION = Set.of(
      FSMStateData.getId(Transition.NEXT, 0), FSMStateData.getId(Transition.BACK, 0),
      FSMStateData.getId(Transition.CONDITION_SATISFIED, 0), FSMStateData.getId(Transition.TUTORIAL_RESTART, 0),
      FSMStateData.getId(Transition.TUTORIAL_RESET_PART, 0), FSMStateData.getId(Transition.TUTORIAL_SKIP_PART, 0),
      FSMStateData.getId(Transition.TUTORIAL_END, 0));

  private static final class ScriptAi extends AICreatureDialogAI {
    ScriptAi() { super("scale", NativeHookFixture.fixtureAiForProbe(false).getEntity(), null); }
    @Override public String getScriptName() { return "scale.lua"; }
  }

  private List<WeakReference<Object>> open(String source, List<String> expected) throws Exception {
    var ai = new ScriptAi();
    var bindings = new SimpleBindings();
    long start = System.nanoTime();
    DialogSystem system;
    long ready;
    var owners = new ArrayList<Object>();
    if (source == null) {
      ready = start;
      system = DialogSystem.load(ai);
    } else {
      var engine = (Compilable) new ScriptEngineManager().getEngineByName("luaj");
      engine.compile(source).eval(bindings);
      var create = (LuaClosure) bindings.get("create");
      ready = System.nanoTime();
      system = (DialogSystem) CoerceLuaToJava.coerce(
          create.call(CoerceJavaToLua.coerce(ai), CoerceJavaToLua.coerce(bindings)), DialogSystem.class);
      owners.add(create);
      owners.add(bindings);
    }
    long built = System.nanoTime();
    var machine = new DialogStateMachine(ai, null, system.getFromState());
    long attached = System.nanoTime();

    owners.addAll(List.of(system, machine, ai, system.getFromState().getClass()
        .getField("npccHandler").get(system.getFromState())));
    var pending = new ArrayDeque<State>();
    pending.add(system.getMainState());
    var seen = Collections.newSetFromMap(new IdentityHashMap<State, Boolean>());
    var nodes = new TreeMap<String, DialogTextState>();
    while (!pending.isEmpty()) {
      var state = pending.removeFirst();
      if (!seen.add(state)) continue;
      Assert.assertSame(machine, state.getMachine());
      owners.add(state);
      if (state instanceof DialogTextState text) {
        String name = String.valueOf(text.getMessage()[0]);
        Assert.assertNull(nodes.put(name, text));
      }
      pending.addAll(state.getStateData().getTransitions().values());
    }
    Assert.assertEquals(expected.size() + 5, seen.size());
    for (String builtIn : List.of("Reset State", "End State", "Total End State")) Assert.assertNotNull(nodes.remove(builtIn));
    Assert.assertEquals(expected.size(), nodes.size());
    Assert.assertSame(nodes.get("PERF_NODE_0"), system.getFromState().getStateData().getOutput(Transition.NEXT)
        .getStateData().getOutput(Transition.NEXT));
    var hookField = DialogTextState.class.getDeclaredField("hook");
    var functionField = DialogTextEntryHook.class.getDeclaredField("handleFunction");
    var argsField = DialogTextEntryHook.class.getDeclaredField("args");
    hookField.setAccessible(true);
    functionField.setAccessible(true);
    argsField.setAccessible(true);
    for (String line : expected) {
      var columns = line.split("\t", -1);
      var text = nodes.get(columns[0]);
      Assert.assertNotNull(text);
      Assert.assertEquals(Long.parseLong(columns[1]), text.getDurationInMs());
      var data = text.getStateData();
      var edges = new TreeMap<Integer, String>();
      for (var edge : data.getTransitions().int2ObjectEntrySet()) {
        if (!NAVIGATION.contains(edge.getIntKey())) {
          var target = (DialogTextState) edge.getValue();
          edges.put(edge.getIntKey(), String.valueOf(target.getMessage()[0]));
        }
      }
      var hook = (DialogTextEntryHook) hookField.get(text);
      if (columns[2].isEmpty()) {
        Assert.assertNull(hook);
      } else {
        Assert.assertNotNull(hook);
        var function = (LuaFunction) functionField.get(hook);
        owners.add(hook);
        owners.add(function);
        var result = function.invoke(CoerceJavaToLua.coerce(ai), (Varargs) argsField.get(hook));
        Assert.assertEquals(Integer.parseInt(columns[2]), result.checkint(1));
      }
      for (int i = 3; i < columns.length; i++) {
        String[] parts = columns[i].split(",", -1);
        int code = Integer.parseInt(parts[0]);
        var transition = hook == null ? Transition.DIALOG_AWNSER : Transition.DIALOG_HOOK;
        int key = FSMStateData.getId(transition, code);
        Assert.assertEquals("wrong destination at " + columns[0], parts[1], edges.remove(key));
        if (hook == null) Assert.assertEquals(parts[2], ((Object[]) data.getArguments().get(key))[0]);
      }
      Assert.assertEquals("unexpected routes at " + columns[0], Collections.emptyMap(), edges);
    }
    var samples = new ArrayList<WeakReference<Object>>();
    for (Object owner : owners) samples.add(new WeakReference<>(owner));
    owners.clear();
    System.gc();
    for (var ref : samples) Assert.assertNotNull("owned sample must survive collection", ref.get());
    Reference.reachabilityFence(system);
    Reference.reachabilityFence(machine);
    Reference.reachabilityFence(bindings);
    System.out.println("SCALE_OPEN " + (ready - start) + " " + (built - ready) + " " + (attached - built) + " " + samples.size());
    return samples;
  }

  public static void main(String[] args) throws Exception {
    var source = Files.readString(Path.of(args[0]));
    var expected = Files.readAllLines(Path.of(args[1]));
    int count = Integer.parseInt(args[2]);
    var retired = new ArrayList<WeakReference<Object>>();
    var probe = new NativeScaleFixture();
    for (int i = 0; i < count; i++) {
      retired.addAll(probe.open(source, expected));
      retired.addAll(probe.open(null, expected));
    }
    System.gc();
    for (var ref : retired) Assert.assertNull("retired owner", ref.get());
    System.out.println("SCALE_COMPLETE " + count + " " + expected.size() + " " + retired.size());
  }
}
