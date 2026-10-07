import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import javax.xml.parsers.DocumentBuilderFactory;
import it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap;
import org.junit.Assert;
import org.luaj.vm2.Globals;
import org.luaj.vm2.lib.jse.CoerceJavaToLua;
import org.luaj.vm2.lib.jse.JsePlatform;
import org.schema.game.common.Starter;
import org.schema.game.common.controller.Ship;
import org.schema.game.common.controller.elements.cargo.CargoCollectionManager;
import org.schema.game.common.data.VoidUniqueSegmentPiece;
import org.schema.game.common.data.element.ElementCollection;
import org.schema.game.common.data.element.ElementInformation;
import org.schema.game.common.data.element.ElementKeyMap;
import org.schema.game.common.data.element.ElementParser;
import org.schema.game.common.data.player.PlayerState;
import org.schema.game.common.data.player.dialog.AICreatureDialogAI;
import org.schema.game.common.data.player.inventory.StashInventory;
import org.schema.game.common.data.world.Universe;
import org.schema.game.server.data.GameServerState;
import org.schema.game.server.data.simulation.SimulationManager;
import org.schema.schine.network.NetworkStateContainer;
import org.schema.schine.network.server.ServerState;
import org.schema.schine.resource.tag.Tag;

/**
 * Original API-only fixture: genuine Ship/PlayerState constructors, cargo routing,
 * giveType, network-buffer enqueue and complete native file serialization/reload.
 * Server startup and voxel refresh are explicit boundaries. A synthetic catalog
 * fills legacy types absent from the installed XML and permits module connections;
 * this is NOT qualification of installed block physics or a live network/world.
 * Only installed binaries/configuration are read; all output stays under /tmp.
 */
public final class NativeCargoSaveFixture {
  private static GameServerState server;
  private static Path directory;
  private static Connection metadata;

  public static void main(String[] args) throws Exception {
    FutureTask<Void> task = new FutureTask<>(() -> {
      new NativeCargoSaveFixture().verify(args);
      return null;
    });
    // Engine workers inherit daemon status from this isolated fixture thread.
    // Await completion/errors explicitly, then let main return naturally; this
    // also avoids unreturning System.exit calls hiding JaCoCo line probes.
    Thread worker = new Thread(task, "cargo-fixture");
    worker.setDaemon(true);
    worker.start();
    task.get(90, TimeUnit.SECONDS);
    System.out.println("NATIVE_CARGO_SAVE_FIXTURE_COMPLETE");
  }

  private void verify(String[] args) throws Exception {
    Assert.assertEquals("expected Lua path and synthetic entity directory", 2, args.length);
    directory = Paths.get(args[1]).toAbsolutePath().normalize();
    Assert.assertTrue(directory.startsWith(Paths.get(System.getProperty("java.io.tmpdir"))));
    Files.createDirectories(directory.resolve("tmp"));
    GameServerState.ENTITY_DATABASE_PATH = directory.toString();
    GameServerState.SEGMENT_DATA_DATABASE_PATH = directory.resolve("DATA").toString() + "/";
    Files.createDirectories(directory.resolve("DATA"));
    System.load("/srv/StarMade/native/linux/libStarMadeNative64.so");
    Starter.registerSerializableFactories();
    ElementParser parser = new ElementParser();
    parser.loadAndParseCustomXML(Paths.get("/srv/StarMade/data/config/BlockConfig.xml").toFile(), false,
      "/srv/StarMade/data/config/BlockTypes.properties", null);
    var elements = parser.getInfoElements();
    var present = new HashSet<Short>();
    for (var element : elements) present.add(element.getId());
    for (short type = 1; type < 2048; type++) {
      if (!present.contains(type)) elements.add(new ElementInformation(type, "fixture type " + type, parser.getRootCategory(), new short[6]));
    }
    for (var element : elements) {
      for (short type = 1; type < 2048; type++) {
        element.getControlling().add(type);
        element.getControlledBy().add(type);
      }
    }
    ElementKeyMap.initElements(elements, parser.getRootCategory());
    short[] keys = new short[elements.size()];
    for (int i = 0; i < keys.length; i++) keys[i] = elements.get(i).getId();
    NativePlayerSaveFixture.field(ElementKeyMap.class, null, "keyArray", keys);
    try (Connection connection = DriverManager.getConnection("jdbc:hsqldb:mem:cargo_metadata", "SA", "")) {
      metadata = connection;
      server = NativePlayerSaveFixture.createState(connection);
      NativePlayerSaveFixture.field(GameServerState.class, server, "udpateTime", System.currentTimeMillis());
      var readBuffers = new it.unimi.dsi.fastutil.objects.ObjectArrayFIFOQueue<java.nio.ByteBuffer>();
      readBuffers.enqueue(java.nio.ByteBuffer.allocate(1024 * 1024));
      NativePlayerSaveFixture.field(GameServerState.class, server, "bufferPool", readBuffers);
      server.getDatabaseIndex().getTableManager().getEntityTable().createTable();
      server.getDatabaseIndex().getTableManager().getEntityEffectTable().createTable();
      server.getDatabaseIndex().getTableManager().getTradeNodeTable().createTable();
      NativePlayerSaveFixture.field(ServerState.class, server, "stateContainer", new NetworkStateContainer(false, server));
      Universe universe = NativePlayerSaveFixture.allocate(Universe.class);
      NativePlayerSaveFixture.field(Universe.class, universe, "sectors", new Int2ObjectOpenHashMap<>());
      NativePlayerSaveFixture.field(Universe.class, universe, "writeMap", new it.unimi.dsi.fastutil.objects.Object2LongOpenHashMap<>());
      NativePlayerSaveFixture.field(GameServerState.class, server, "universe", universe);
      NativePlayerSaveFixture.field(GameServerState.class, server, "simulationManager", new SimulationManager(server));
      server.setBlockBehaviorConfig(DocumentBuilderFactory.newInstance().newDocumentBuilder().parse("/srv/StarMade/data/config/blockBehaviorConfig.xml"));
      Globals lua = JsePlatform.standardGlobals();
      lua.set("native", CoerceJavaToLua.coerce(new CargoDialog("CargoAlice", 100)));
      lua.set("nativeOther", CoerceJavaToLua.coerce(new CargoDialog("CargoBob", 70)));
      Assert.assertEquals("CARGO_ASSERTIONS_COMPLETE", lua.load(Files.readString(Paths.get(args[0]), StandardCharsets.UTF_8), "native-cargo.lua").call().checkjstring());
    }
  }

  private static Ship ship(String name) {
    Ship ship = new Ship(server);
    ship.initialize();
    ship.getWorldTransform().setIdentity();
    ship.setUniqueIdentifier("ENTITY_SHIP_" + name);
    ship.setRealName("Synthetic " + name);
    ship.newNetworkObject();
    ship.getNetworkObject().init();
    ship.getNetworkObject().addObserversForFields();
    return ship;
  }

  public static class CargoDialog extends AICreatureDialogAI {
    public final Ship owner;
    public StashInventory cargo;
    public CargoDialog(String name, long credits) throws Exception {
      super("cargo-fixture", new PlayerState(server), null);
      getEntity().setName(name);
      getEntity().setCredits(credits);
      owner = ship(name);
      cargo = new StashInventory(owner.getManagerContainer(), 42);
      owner.getManagerContainer().getInventories().put(42L, cargo);
      VoidUniqueSegmentPiece block = new VoidUniqueSegmentPiece();
      block.uniqueIdentifierSegmentController = owner.getUniqueIdentifier();
      block.setSegmentController(owner);
      ElementCollection.getPosFromIndex(42L, block.voidPos);
      var collection = new CargoCollectionManager(block, owner, owner.getManagerContainer().getCargo().getElementManager()) {
        @Override protected void pieceRefresh() { /* No voxel world in this fixture. */ }
      };
      owner.getManagerContainer().getCargo().getCollectionManagersMap().put(42L, collection);
      NativePlayerSaveFixture.field(PlayerState.class, getEntity(), "currentSectorId", owner.getSectorId());
      NativePlayerSaveFixture.field(PlayerState.class, getEntity(), "cargoInventoryBlock", block);
      server.getLocalAndRemoteObjectContainer().getUidObjectMap().put(owner.getUniqueIdentifier(), owner);
      getEntity().setUseCargoInventory(true);
      Assert.assertSame(cargo, getEntity().getInventory());
    }
    @Override public String getConverationParterName() { return "Cargo fixture"; }
    public void checkpoint() throws Exception {
      server.getController().writeEntity(getEntity(), true);
      server.getController().writeEntity(owner, true);
    }
    public void verifyWriterLock(String fault) throws Exception {
      checkpoint();
      Ship target = owner;
      if (fault.equals("lock-stale")) {
        target = ship("stale");
        target.fromTagStructure(owner.toTagStructure());
      }
      long credits = getEntity().getCredits();
      int count = cargo.getOverallQuantity((short) 424);
      NativePlayerSaveFixture.assertWriterLock(server, directory, target, fault,
        () -> assertSaved(credits, count),
        () -> cargo.incExistingOrNextFreeSlot((short) 424, 2),
        () -> assertSaved(credits, count + 2));
    }
    public void assertSaved(long credits, int quantity) throws Exception {
      NativePlayerSaveFixture.assertSaved(server, directory, getEntity().getName(), credits, 0);
      Ship loaded = ship("reloaded");
      loaded.fromTagStructure(Tag.readFrom(Files.newInputStream(directory.resolve(owner.getUniqueIdentifier() + ".ent")), true, false));
      Assert.assertEquals(owner.getUniqueIdentifier(), loaded.getUniqueIdentifier());
      Assert.assertEquals("saved cargo quantity", quantity, loaded.getManagerContainer().getInventory(42L).getOverallQuantity((short) 424));
      Assert.assertEquals(0, getEntity().getPersonalInventory().getOverallQuantity((short) 424));
    }
    public void restore() throws Exception {
      getEntity().fromTagStructure(Tag.readFrom(Files.newInputStream(directory.resolve(getEntity().getUniqueIdentifier() + ".ent")), true, false));
      owner.fromTagStructure(Tag.readFrom(Files.newInputStream(directory.resolve(owner.getUniqueIdentifier() + ".ent")), true, false));
      cargo = (StashInventory) owner.getManagerContainer().getInventory(42L);
      Assert.assertSame(cargo, getEntity().getInventory());
    }
    public void obstruct(String uid) throws Exception {
      Assert.assertTrue(Arrays.asList(getEntity().getUniqueIdentifier(), owner.getUniqueIdentifier()).contains(uid));
      Path temporary = directory.resolve("tmp/" + uid + ".ent.tmp");
      Files.createDirectory(temporary);
      Files.createFile(temporary.resolve("blocker"));
    }
    public void clearObstruction(String uid) throws Exception {
      Assert.assertTrue(Arrays.asList(getEntity().getUniqueIdentifier(), owner.getUniqueIdentifier()).contains(uid));
      Path temporary = directory.resolve("tmp/" + uid + ".ent.tmp");
      Files.delete(temporary.resolve("blocker"));
      Files.delete(temporary);
    }
    public void failMetadataWrite() throws Exception {
      try (var statement = metadata.createStatement()) { statement.executeUpdate("DROP TABLE TRADE_NODES"); }
    }
  }
}
