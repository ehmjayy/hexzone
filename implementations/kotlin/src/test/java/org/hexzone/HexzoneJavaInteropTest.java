package org.hexzone;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HexzoneJavaInteropTest {
    @Test
    void unsignedLongInteropHandlesHighBitCodes() {
        String maxCode = "8fffffffffffffff";
        long bits = Hexzone.toIntUnsigned(maxCode);
        // Signed Java representation is negative, unsigned hex matches exactly
        assertTrue(bits < 0L);
        assertEquals(maxCode, Long.toUnsignedString(bits, 16));
        assertEquals(maxCode, Hexzone.fromIntUnsigned(bits));

        assertThrows(IllegalArgumentException.class, () -> Hexzone.fromIntUnsigned(0L));
        assertThrows(IllegalArgumentException.class, () -> Hexzone.fromIntUnsigned(-1L));
        assertThrows(
                IllegalArgumentException.class,
                () -> Hexzone.fromIntUnsigned(Long.parseUnsignedLong("9000000000000000", 16))
        );
    }

    @Test
    void basicJavaFacadeCallsWork() {
        String code = Hexzone.fromLatLon(37.7749, -122.4194, 12);
        assertTrue(Hexzone.isValid(code));
        assertFalse(Hexzone.isValid(null));
        assertEquals("hexzone:" + code, Hexzone.toUri(code));
        assertEquals(3, Hexzone.boundary(code).size());
        assertEquals(12, Hexzone.boundary(code, 4).size());
        assertEquals(16, Hexzone.children(code).size());
    }
}
