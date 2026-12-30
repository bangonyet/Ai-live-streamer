package id.aistudio.livestreamer;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;

import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

public class TikTokWebcastDecoderTest {
    @Test
    public void decodesLiveEventsAndBuildsRequiredAck() throws IOException {
        byte[] chat = message("WebcastChatMessage",
                bytesField(2, bytesField(3, utf8("Ayu"))),
                bytesField(3, utf8("Halo")));
        byte[] gift = message("WebcastGiftMessage",
                bytesField(7, bytesField(3, utf8("Budi"))),
                bytesField(15, bytesField(2, utf8("Mawar"))),
                varintField(5, 3));
        byte[] join = message("WebcastMemberMessage",
                bytesField(2, bytesField(3, utf8("Cici"))));
        byte[] like = message("WebcastLikeMessage",
                bytesField(2, bytesField(3, utf8("Dodi"))),
                varintField(3, 10));
        byte[] response = concat(
                bytesField(1, chat),
                bytesField(1, gift),
                bytesField(1, join),
                bytesField(1, like),
                bytesField(5, utf8("internal-extension")),
                varintField(9, 1));
        byte[] frame = concat(
                varintField(2, 123),
                bytesField(6, utf8("pb")),
                bytesField(7, utf8("msg")),
                bytesField(8, response));

        TikTokWebcastDecoder.DecodedFrame decoded = TikTokWebcastDecoder.decode(frame);

        assertEquals(4, decoded.events.size());
        assertEquals("chat", decoded.events.get(0).type);
        assertEquals("Ayu", decoded.events.get(0).user);
        assertEquals("Halo", decoded.events.get(0).comment);
        assertEquals("gift", decoded.events.get(1).type);
        assertEquals("Mawar", decoded.events.get(1).giftName);
        assertEquals(3, decoded.events.get(1).repeatCount);
        assertEquals("join", decoded.events.get(2).type);
        assertEquals("like", decoded.events.get(3).type);
        assertEquals(10, decoded.events.get(3).count);
        assertNotNull(decoded.ack);

        List<TestField> ackFields = readFields(decoded.ack);
        assertEquals(123, varintValue(ackFields, 2));
        assertEquals("pb", stringValue(ackFields, 6));
        assertEquals("ack", stringValue(ackFields, 7));
        assertEquals("internal-extension", stringValue(ackFields, 8));
    }

    @Test(expected = IOException.class)
    public void rejectsTruncatedProtobufFields() throws IOException {
        TikTokWebcastDecoder.decode(new byte[]{0x12, 0x04, 0x01});
    }

    private static byte[] message(String method, byte[]... fields) {
        return concat(bytesField(1, utf8(method)), bytesField(2, concat(fields)));
    }

    private static byte[] utf8(String value) {
        return value.getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }

    private static byte[] varintField(int number, long value) {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        writeVarint(output, (long) number << 3);
        writeVarint(output, value);
        return output.toByteArray();
    }

    private static byte[] bytesField(int number, byte[] value) {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        writeVarint(output, ((long) number << 3) | 2);
        writeVarint(output, value.length);
        output.write(value, 0, value.length);
        return output.toByteArray();
    }

    private static byte[] concat(byte[]... values) {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        for (byte[] value : values) output.write(value, 0, value.length);
        return output.toByteArray();
    }

    private static void writeVarint(ByteArrayOutputStream output, long value) {
        while ((value & ~0x7fL) != 0) {
            output.write((int) ((value & 0x7f) | 0x80));
            value >>>= 7;
        }
        output.write((int) value);
    }

    private static List<TestField> readFields(byte[] data) {
        java.util.ArrayList<TestField> fields = new java.util.ArrayList<>();
        int position = 0;
        while (position < data.length) {
            Varint key = readVarint(data, position);
            position = key.end;
            int number = (int) (key.value >>> 3);
            int wire = (int) (key.value & 7);
            if (wire == 0) {
                Varint value = readVarint(data, position);
                fields.add(new TestField(number, wire, value.value, null));
                position = value.end;
            } else if (wire == 2) {
                Varint length = readVarint(data, position);
                position = length.end;
                int end = position + (int) length.value;
                byte[] value = new byte[end - position];
                System.arraycopy(data, position, value, 0, value.length);
                fields.add(new TestField(number, wire, 0, value));
                position = end;
            } else {
                throw new AssertionError("Unexpected wire type in test ACK");
            }
        }
        return fields;
    }

    private static long varintValue(List<TestField> fields, int number) {
        for (TestField field : fields) {
            if (field.number == number && field.wire == 0) return field.value;
        }
        return 0;
    }

    private static String stringValue(List<TestField> fields, int number) {
        for (TestField field : fields) {
            if (field.number == number && field.wire == 2) {
                return new String(field.bytes, java.nio.charset.StandardCharsets.UTF_8);
            }
        }
        return "";
    }

    private static Varint readVarint(byte[] data, int position) {
        long value = 0;
        int shift = 0;
        while (position < data.length) {
            int next = data[position++] & 0xff;
            value |= (long) (next & 0x7f) << shift;
            if ((next & 0x80) == 0) return new Varint(value, position);
            shift += 7;
        }
        throw new AssertionError("Truncated varint in test ACK");
    }

    private static final class TestField {
        final int number;
        final int wire;
        final long value;
        final byte[] bytes;

        TestField(int number, int wire, long value, byte[] bytes) {
            this.number = number;
            this.wire = wire;
            this.value = value;
            this.bytes = bytes;
        }
    }

    private static final class Varint {
        final long value;
        final int end;

        Varint(long value, int end) {
            this.value = value;
            this.end = end;
        }
    }
}
