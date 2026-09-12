import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import org.junit.Assert;

/** Exercises a disposable in-memory HSQLDB; no StarMade world database is opened. */
public final class HsqldbContractFixture {
  private HsqldbContractFixture() { }

  public static void main(String[] args) throws Exception {
    if (args.length == 0) {
      Class.forName("org.hsqldb.jdbc.JDBCDriver");
      try (Connection connection = DriverManager.getConnection("jdbc:hsqldb:mem:l01_contract", "SA", "");
          PreparedStatement create = connection.prepareStatement("CREATE TABLE contract_value (id INTEGER PRIMARY KEY, value VARCHAR(32), nullable INTEGER)")) {
        create.execute();
        try (PreparedStatement insert = connection.prepareStatement("INSERT INTO contract_value VALUES (?, ?, ?)");
            PreparedStatement query = connection.prepareStatement("SELECT value, nullable FROM contract_value WHERE id = ?")) {
          insert.setInt(1, 7);
          insert.setString(2, "value");
          insert.setNull(3, java.sql.Types.INTEGER);
          Assert.assertEquals("insert count", 1, insert.executeUpdate());
          query.setInt(1, 7);
          try (ResultSet result = query.executeQuery()) {
            Assert.assertTrue("row", result.next());
            Assert.assertEquals("value", result.getString(1));
            Assert.assertNull(result.getObject(2));
            Assert.assertFalse("one row", result.next());
          }
        }
      }
      System.out.println("HSQLDB_CONTRACT_ASSERTIONS_COMPLETE");
      System.out.println("HSQLDB_CONTRACT_FIXTURE_COMPLETE");
      return;
    }
    throw new IllegalArgumentException("unsupported fixture mode");
  }
}
