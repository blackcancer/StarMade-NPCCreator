import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.Collections;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import it.unimi.dsi.fastutil.ints.IntCollection;
import org.junit.Assert;
import org.luaj.vm2.Globals;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.schema.game.common.data.element.ElementCategory;
import org.schema.game.common.data.element.ElementInformation;
import org.schema.game.common.data.element.ElementKeyMap;
import org.schema.game.client.data.GameStateInterface;
import org.schema.game.common.data.SendableGameState;
import org.schema.schine.network.StateInterface;
import org.schema.game.common.data.player.PlayerState;
import org.schema.game.server.data.GameServerState;
import org.schema.schine.resource.tag.Tag;
import org.schema.game.common.controller.Ship;
import org.schema.game.common.controller.FloatingRock;
import org.schema.game.common.controller.elements.ManagerContainer;
import org.schema.game.common.controller.elements.ShipManagerContainer;
import org.schema.game.common.controller.elements.InventoryMap;
import org.schema.game.common.data.world.SimpleTransformableSendableObject;
import org.schema.game.common.data.player.inventory.StashInventory;
import org.schema.game.common.data.player.dialog.AICreatureDialogAI;
import org.schema.game.common.data.player.inventory.InventoryHolder;
import org.schema.game.common.data.player.inventory.PlayerInventory;
import org.schema.schine.ai.stateMachines.State;

/**
 * Original API-only effect fixture. Inventory arithmetic and credit methods are
 * installed engine code. Capacity and network delivery are explicit boundaries;
 * no live server, world, account or copied StarMade implementation is used.
 */
public final class NativeEconomyFixture {
  private static GameServerState server;
  public static void main(String[] args) throws Exception {
    Assert.assertEquals("expected one Lua path", 1, args.length);
    new NativeEconomyFixture().verify(args[0]);
    System.out.println("NATIVE_ECONOMY_FIXTURE_COMPLETE");
  }

  private void verify(String path) throws Exception {
    ElementCategory category = new ElementCategory("fixture", null);
    ElementInformation item = new ElementInformation((short) 424, "fixture ore", category, new short[6]);
    item.volume = 1.0f;
    ElementKeyMap.initElements(Collections.singletonList(item), category);
    Path directory = Files.createTempDirectory(Paths.get(System.getProperty("user.dir")), "native-economy-entities-");
    Assert.assertTrue(directory.startsWith(Paths.get(System.getProperty("java.io.tmpdir"))));
    Files.createDirectory(directory.resolve("tmp"));
    GameServerState.ENTITY_DATABASE_PATH = directory.toString();
    try (Connection connection = DriverManager.getConnection("jdbc:hsqldb:mem:native_economy_metadata", "SA", "")) {
      server = NativePlayerSaveFixture.createState(connection);
      Globals lua = JsePlatform.standardGlobals();
      lua.set("native", CoerceJavaToLua.coerce(new FixtureDialog("Alice")));
      lua.set("nativeOther", CoerceJavaToLua.coerce(new FixtureDialog("Bob")));
      Assert.assertEquals("ECONOMY_ASSERTIONS_COMPLETE", lua.load(new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8), "native-economy.lua").call().checkjstring());
    }
  }

  public static final class InventoryBoundary implements InvocationHandler {
    public double capacity = 100.0;
    public int modifications;
    public int expectedModifiedSlots = 1;
    public int lastSlot = -1;
    public double volumeBefore;
    public double volumeAfter;
    public String volumeTrace = "";
    public boolean failNotification;
    private final SendableGameState gameState;
    private final StateInterface state;
    public InventoryBoundary() throws Exception {
      Class<?> type = Class.forName("sun.misc.Unsafe");
      Field field = type.getDeclaredField("theUnsafe");
      field.setAccessible(true);
      gameState = (SendableGameState) type.getMethod("allocateInstance", Class.class).invoke(field.get(null), SendableGameState.class);
      state = (StateInterface) Proxy.newProxyInstance(StateInterface.class.getClassLoader(), new Class<?>[] { StateInterface.class, GameStateInterface.class }, this);
    }
    @Override public Object invoke(Object proxy, Method method, Object[] args) {
      if (method.getName().equals("getState")) return state;
      if (method.getName().equals("getGameState")) return gameState;
      if (method.getName().equals("getCapacityFor")) return capacity;
      if (method.getName().equals("volumeChanged")) {
        volumeBefore = ((Double) args[0]).doubleValue();
        volumeAfter = ((Double) args[1]).doubleValue();
        volumeTrace += volumeBefore + ":" + volumeAfter + ";";
        return null;
      }
      if (!method.getName().equals("sendInventoryModification")) throw new IllegalStateException("Unexpected inventory boundary: " + method.getName());
      IntCollection slots = (IntCollection) args[0];
      Assert.assertEquals(Long.MIN_VALUE, ((Long) args[1]).longValue());
      Assert.assertEquals(expectedModifiedSlots, slots.size());
      lastSlot = slots.iterator().nextInt();
      modifications++;
      if (failNotification) throw new IllegalStateException("INJECTED_NOTIFICATION_FAILURE");
      return null;
    }
  }

  /** Real native owner/type/registry accessors; deliberately NOT a cargo-save fixture. */
  public static final class SaveTargets {
    public final Ship ship = NativePlayerSaveFixture.allocate(Ship.class);
    public final FloatingRock rock = NativePlayerSaveFixture.allocate(FloatingRock.class);
    public final ShipManagerContainer holder = NativePlayerSaveFixture.allocate(ShipManagerContainer.class);
    public final StashInventory cargo = new StashInventory(holder, 42);
    public SaveTargets() throws Exception {
      NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, ship, "state", server);
      NativePlayerSaveFixture.field(SimpleTransformableSendableObject.class, rock, "state", server);
      ship.setUniqueIdentifier("ENTITY_SHIP_SAVE_FIXTURE");
      rock.setUniqueIdentifier("ENTITY_FLOATINGROCK_SAVE_FIXTURE");
      NativePlayerSaveFixture.field(ManagerContainer.class, holder, "inventories", new InventoryMap());
      holder.getInventories().put(42L, cargo);
      setOwner(ship);
    }
    public void setOwner(Ship owner) throws Exception {
      NativePlayerSaveFixture.field(ManagerContainer.class, holder, "segmentController", owner);
    }
  }

  public static final class FixtureDialog extends AICreatureDialogAI {
    public final InventoryBoundary boundary = new InventoryBoundary();
    private final AICreatureDialogAI routing = NativeHookFixture.fixtureAiForProbe(false);
    public FixtureDialog(String playerName) throws Exception {
      super("fixture", new PlayerState(server), null);
      getEntity().setName(playerName);
      InventoryHolder holder = (InventoryHolder) Proxy.newProxyInstance(InventoryHolder.class.getClassLoader(), new Class<?>[] { InventoryHolder.class }, boundary);
      getEntity().setInventory(new PlayerInventory(holder, Long.MIN_VALUE));
    }
    public void assertSaved(long credits, int quantity) throws Exception {
      NativePlayerSaveFixture.assertSaved(server, Paths.get(GameServerState.ENTITY_DATABASE_PATH), getEntity().getName(), credits, quantity);
    }
    public void saveCheckpoint(String directory) throws Exception {
      Path target = Paths.get(directory).toAbsolutePath().normalize();
      Assert.assertTrue(target.startsWith(Paths.get(System.getProperty("java.io.tmpdir"))));
      Files.createDirectories(target.resolve("tmp"));
      GameServerState.ENTITY_DATABASE_PATH = target.toString();
      server.getController().writeEntity(getEntity(), true);
    }
    public void loadCheckpoint(String directory) throws Exception {
      Path target = Paths.get(directory).toAbsolutePath().normalize();
      Assert.assertTrue(target.startsWith(Paths.get(System.getProperty("java.io.tmpdir"))));
      GameServerState.ENTITY_DATABASE_PATH = target.toString();
      getEntity().fromTagStructure(Tag.readFrom(Files.newInputStream(target.resolve(getEntity().getUniqueIdentifier() + ".ent")), true, false));
    }
    @Override public String getConverationParterName() { return "Fixture NPC"; }
    // Record actual native hook transitions without requiring a running server AI.
    @Override public State getStateCurrent() { return routing.getStateCurrent(); }
    @Override public int setConversationState(String value) { return routing.setConversationState(value); }
  }
}
