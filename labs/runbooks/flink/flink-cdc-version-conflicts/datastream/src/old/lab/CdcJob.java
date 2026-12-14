package lab;

import com.ververica.cdc.connectors.mysql.source.MySqlSource;
import com.ververica.cdc.debezium.JsonDebeziumDeserializationSchema;
import org.apache.flink.api.common.eventtime.WatermarkStrategy;
import org.apache.flink.streaming.api.environment.StreamExecutionEnvironment;

/** The same job as src/new, with the imports of Flink CDC 2.0 to 3.0. */
public class CdcJob {
    public static void main(String[] args) throws Exception {
        MySqlSource<String> source = MySqlSource.<String>builder()
                .hostname("source")
                .port(3306)
                .databaseList("inventory")
                .tableList("inventory.customers")
                .username("flinkcdc")
                .password("labpw")
                .serverId("5501")
                .serverTimeZone("UTC")
                .deserializer(new JsonDebeziumDeserializationSchema())
                .build();

        StreamExecutionEnvironment env = StreamExecutionEnvironment.getExecutionEnvironment();
        env.enableCheckpointing(3000);
        env.fromSource(source, WatermarkStrategy.noWatermarks(), "MySQL CDC source").print();
        env.execute("datastream-cdc");
    }
}
