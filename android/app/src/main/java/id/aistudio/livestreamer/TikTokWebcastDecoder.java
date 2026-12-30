package id.aistudio.livestreamer;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.GZIPInputStream;

final class TikTokWebcastDecoder {
    private static final int MAX_FRAME_SIZE = 8 * 1024 * 1024;

    private TikTokWebcastDecoder() {}

    static DecodedFrame decode(byte[] frame) throws IOException {
        List<Field> envelope = readFields(frame);
        long logId = firstVarint(envelope, 2, 0);
        String encoding = firstString(envelope, 6);
        String payloadType = firstString(envelope, 7);
        byte[] payload = firstBytes(envelope, 8);
        if (payload == null || "ack".equals(payloadType)) {
            return new DecodedFrame(null, new ArrayList<>());
        }
        if ("gzip".equalsIgnoreCase(encoding) || isGzip(payload)) {
            payload = unzip(payload);
        }

        List<Field> response = readFields(payload);
        List<Event> events = new ArrayList<>();
        for (byte[] messageBytes : allBytes(response, 1)) {
            Event event = decodeMessage(messageBytes);
            if (event != null) events.add(event);
        }

        byte[] ack = null;
        if (firstVarint(response, 9, 0) != 0 && logId != 0) {
            String internalExt = firstString(response, 5);
            if (!internalExt.isEmpty()) ack = createAck(logId, internalExt);
        }
        return new DecodedFrame(ack, events);
    }

    private static Event decodeMessage(byte[] encodedMessage) throws IOException {
        List<Field> message = readFields(encodedMessage);
        String method = firstString(message, 1);
        byte[] payload = firstBytes(message, 2);
        if (payload == null) return null;

        List<Field> fields = readFields(payload);
        switch (method) {
            case "WebcastChatMessage":
                return new Event("chat", readUser(fields, 2),
                        firstString(fields, 3), null, 1, 0);
            case "WebcastGiftMessage":
                byte[] giftBytes = firstBytes(fields, 15);
                String giftName = giftBytes == null
                        ? "Gift" : firstString(readFields(giftBytes), 2);
                long repeatCount = firstVarint(fields, 5, 0);
                if (repeatCount == 0) repeatCount = firstVarint(fields, 4, 1);
                return new Event("gift", readUser(fields, 7), null,
                        giftName.isEmpty() ? "Gift" : giftName, repeatCount, 0);
            case "WebcastMemberMessage":
                return new Event("join", readUser(fields, 2), null, null, 1, 0);
            case "WebcastLikeMessage":
                return new Event("like", readUser(fields, 2), null, null,
                        1, firstVarint(fields, 3, 1));
            default:
                return null;
        }
    }

    private static String readUser(List<Field> message, int fieldNumber) throws IOException {
        byte[] userBytes = firstBytes(message, fieldNumber);
        if (userBytes == null) return "Penonton";
        List<Field> user = readFields(userBytes);
        String nickname = firstString(user, 3);
        if (nickname.isEmpty()) nickname = firstString(user, 38);
        return nickname.isEmpty() ? "Penonton" : nickname;
    }

    private static byte[] createAck(long logId, String internalExt) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        writeVarintField(out, 2, logId);
        writeBytesField(out, 6, "pb".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        writeBytesField(out, 7, "ack".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        writeBytesField(out, 8, internalExt.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return out.toByteArray();
    }

    private static void writeVarintField(ByteArrayOutputStream out, int field, long value) {
        writeVarint(out, ((long) field << 3));
        writeVarint(out, value);
    }

    private static void writeBytesField(ByteArrayOutputStream out, int field, byte[] value) {
        writeVarint(out, ((long) field << 3) | 2);
        writeVarint(out, value.length);
        out.write(value, 0, value.length);
    }

    private static void writeVarint(ByteArrayOutputStream out, long value) {
        while ((value & ~0x7fL) != 0) {
            out.write((int) ((value & 0x7f) | 0x80));
            value >>>= 7;
        }
        out.write((int) value);
    }

    private static List<Field> readFields(byte[] data) throws IOException {
        if (data.length > MAX_FRAME_SIZE) throw new IOException("Protobuf frame too large");
        Reader reader = new Reader(data);
        List<Field> fields = new ArrayList<>();
        while (reader.hasRemaining()) {
            long key = reader.readVarint();
            int number = (int) (key >>> 3);
            int wireType = (int) (key & 7);
            if (number == 0) throw new IOException("Invalid protobuf field number");
            switch (wireType) {
                case 0:
                    fields.add(new Field(number, wireType, reader.readVarint(), null));
                    break;
                case 1:
                    reader.skip(8);
                    break;
                case 2:
                    fields.add(new Field(number, wireType, 0, reader.readLengthDelimited()));
                    break;
                case 5:
                    reader.skip(4);
                    break;
                default:
                    throw new IOException("Unsupported protobuf wire type");
            }
        }
        return fields;
    }

    private static String firstString(List<Field> fields, int number) {
        byte[] bytes = firstBytes(fields, number);
        return bytes == null ? "" : new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
    }

    private static byte[] firstBytes(List<Field> fields, int number) {
        for (Field field : fields) {
            if (field.number == number && field.wireType == 2) return field.bytes;
        }
        return null;
    }

    private static List<byte[]> allBytes(List<Field> fields, int number) {
        List<byte[]> result = new ArrayList<>();
        for (Field field : fields) {
            if (field.number == number && field.wireType == 2) result.add(field.bytes);
        }
        return result;
    }

    private static long firstVarint(List<Field> fields, int number, long defaultValue) {
        for (Field field : fields) {
            if (field.number == number && field.wireType == 0) return field.value;
        }
        return defaultValue;
    }

    private static boolean isGzip(byte[] bytes) {
        return bytes.length > 2 && (bytes[0] & 0xff) == 0x1f
                && (bytes[1] & 0xff) == 0x8b && (bytes[2] & 0xff) == 0x08;
    }

    private static byte[] unzip(byte[] compressed) throws IOException {
        try (GZIPInputStream input = new GZIPInputStream(new ByteArrayInputStream(compressed));
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int total = 0;
            int count;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > MAX_FRAME_SIZE) throw new IOException("Decompressed frame too large");
                output.write(buffer, 0, count);
            }
            return output.toByteArray();
        }
    }

    static final class DecodedFrame {
        final byte[] ack;
        final List<Event> events;

        DecodedFrame(byte[] ack, List<Event> events) {
            this.ack = ack;
            this.events = events;
        }
    }

    static final class Event {
        final String type;
        final String user;
        final String comment;
        final String giftName;
        final long repeatCount;
        final long count;

        Event(String type, String user, String comment, String giftName,
              long repeatCount, long count) {
            this.type = type;
            this.user = user;
            this.comment = comment;
            this.giftName = giftName;
            this.repeatCount = repeatCount;
            this.count = count;
        }
    }

    private static final class Field {
        final int number;
        final int wireType;
        final long value;
        final byte[] bytes;

        Field(int number, int wireType, long value, byte[] bytes) {
            this.number = number;
            this.wireType = wireType;
            this.value = value;
            this.bytes = bytes;
        }
    }

    private static final class Reader {
        private final byte[] data;
        private int position;

        Reader(byte[] data) {
            this.data = data;
        }

        boolean hasRemaining() {
            return position < data.length;
        }

        long readVarint() throws IOException {
            long value = 0;
            for (int shift = 0; shift < 64; shift += 7) {
                if (position >= data.length) throw new IOException("Truncated protobuf varint");
                int next = data[position++] & 0xff;
                value |= (long) (next & 0x7f) << shift;
                if ((next & 0x80) == 0) return value;
            }
            throw new IOException("Invalid protobuf varint");
        }

        byte[] readLengthDelimited() throws IOException {
            long length = readVarint();
            if (length < 0 || length > MAX_FRAME_SIZE || length > data.length - position) {
                throw new IOException("Invalid protobuf field length");
            }
            int end = position + (int) length;
            byte[] bytes = new byte[(int) length];
            System.arraycopy(data, position, bytes, 0, bytes.length);
            position = end;
            return bytes;
        }

        void skip(int length) throws IOException {
            if (length > data.length - position) throw new IOException("Truncated protobuf field");
            position += length;
        }
    }
}
