package com.store.user;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PhonesTest {

    @ParameterizedTest(name = "{0} -> {1}")
    @CsvSource(delimiterString = "|", value = {
        "0791234567     | 0791234567",
        "079 123 4567   | 0791234567",
        "079-123-4567   | 0791234567",
        "079.123.4567   | 0791234567",
        "+962791234567  | 0791234567",
        "00962791234567 | 0791234567",
        "962791234567   | 0791234567",
        "791234567      | 0791234567",
        "٠٧٩١٢٣٤٥٦٧     | 0791234567",   // Arabic-Indic digits
        "۰۷۹۱۲۳۴۵۶۷     | 0791234567",   // Persian digits
        "(079) 1234567  | 0791234567",
    })
    void normalizesToLocalFormat(String raw, String expected) {
        assertThat(Phones.normalize(raw)).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({"12345", "0691234567"})
    void leavesOtherNumbersAloneSoValidationCanRejectThem(String raw) {
        assertThat(Phones.normalize(raw)).isEqualTo(raw);
    }

    @org.junit.jupiter.api.Test
    void nullBecomesEmpty() {
        assertThat(Phones.normalize(null)).isEmpty();
    }

    @org.junit.jupiter.api.Test
    void stripsInvisibleDirectionMarksFromPastedNumbers() {
        assertThat(Phones.normalize("‎0791234567‏")).isEqualTo("0791234567");
    }
}
