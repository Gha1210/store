package com.store.staff;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

import com.store.IntegrationTest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

/** The employee area (/api/staff/**): same order rules as the admin, minus costs, plus the owner's limits. */
class StaffAreaIT extends IntegrationTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Amman"));

    private long staffOrder(long variantId, int qty) throws Exception {
        Res r = staffPost("/api/staff/orders", order("COD", variantId, qty));
        assertThat(r.status()).as(String.valueOf(r.body())).isEqualTo(200);
        return r.body().get("id").asLong();
    }

    // ------------------------------------------------------------------ no costs, ever

    @Test
    void staffAnswersNeverCarryWholesalePricesOrCosts() throws Exception {
        long v = product("فستان سهرة", "7.35", "20.00", "أسود", "M", 5);
        long id = staffOrder(v, 2);
        adminPost("/api/admin/orders/" + id + "/delivery", Map.of("deliveryCost", "3.65"));

        for (String path : List.of("/api/staff/orders/" + id, "/api/staff/orders", "/api/staff/orders/meta",
                                   "/api/staff/orders/variant-options", "/api/staff/inventory")) {
            Res r = staffGet(path);
            assertThat(r.status()).as(path).isEqualTo(200);
            String text = r.body().toString();
            assertThat(text).as(path).doesNotContain("wholesale", "itemsCost", "deliveryCost", "7.35", "3.65");
        }
        // the same order seen by the admin does carry them, so the test above is meaningful
        assertThat(adminGet("/api/admin/orders/" + id).body().toString()).contains("7.35", "3.65");
    }

    @Test
    void ordersEnteredByStaffAreMarkedAsTheirs() throws Exception {
        long v = product("جاكيت", "10", "25", "بني", "L", 3);
        Res r = staffPost("/api/staff/orders", order("COD", v, 1));
        assertThat(r.body().get("source").asText()).isEqualTo("EMPLOYEE");
        assertThat(r.body().get("createdById").asLong()).isEqualTo(staffId);
        assertThat(r.body().get("createdByName").asText()).isEqualTo("Test Staff");
        assertThat(stock(v)).isEqualTo(2);

        // and they can edit it while it is still being prepared
        long id = r.body().get("id").asLong();
        Res edit = staffPut("/api/staff/orders/" + id, order("COD", v, 3));
        assertThat(edit.status()).isEqualTo(200);
        assertThat(stock(v)).isZero();
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    // ------------------------------------------------------------------ status, payment, delivery

    @Test
    void staffCanMoveEveryStatusAndCancelPutsPiecesBack() throws Exception {
        long v = product("بلوزة", "5", "12", "أبيض", "S", 4);
        long shipped = staffOrder(v, 1);
        assertThat(staffPost("/api/staff/orders/" + shipped + "/status", Map.of("status", "SHIPPED")).status()).isEqualTo(200);
        assertThat(staffPost("/api/staff/orders/" + shipped + "/status", Map.of("status", "REFUSED")).status()).isEqualTo(200);

        long cancelled = staffOrder(v, 2);
        Res r = staffPost("/api/staff/orders/" + cancelled + "/status", Map.of("status", "CANCELLED", "note", "غيّرت رأيها"));
        assertThat(r.body().get("status").asText()).isEqualTo("CANCELLED");
        assertThat(stock(v)).isEqualTo(4);
        assertThat(db.queryForObject("SELECT changed_by FROM order_status_history WHERE order_id = ? AND to_status = 'CANCELLED'",
            Long.class, cancelled)).isEqualTo(staffId);

        // the agreed flow still applies
        assertThat(staffPost("/api/staff/orders/" + cancelled + "/status", Map.of("status", "PREPARING")).status()).isEqualTo(409);
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    @Test
    void staffConfirmsPaymentButOnlyTheAdminCanUndoIt() throws Exception {
        long v = product("ترنج", "8", "18", "رمادي", "M", 2);
        long id = staffOrder(v, 1);
        assertThat(staffPost("/api/staff/orders/" + id + "/payment", Map.of("paymentStatus", "PAID")).status()).isEqualTo(200);

        Res undo = staffPost("/api/staff/orders/" + id + "/payment", Map.of("paymentStatus", "UNPAID"));
        assertThat(undo.status()).isEqualTo(403);
        assertThat(undo.error()).contains("للمدير");
        assertThat(db.queryForObject("SELECT payment_status FROM orders WHERE id = ?", String.class, id)).isEqualTo("PAID");

        assertThat(adminPost("/api/admin/orders/" + id + "/payment", Map.of("paymentStatus", "UNPAID")).status()).isEqualTo(200);
    }

    @Test
    void cliqTransferConfirmedByStaffReleasesTheOrder() throws Exception {
        long v = product("ترنج", "8", "18", "رمادي", "M", 2);
        long id = staffPost("/api/staff/orders", order("CLIQ", v, 1)).body().get("id").asLong();
        Res r = staffPost("/api/staff/orders/" + id + "/payment",
            Map.of("paymentStatus", "PAID", "proofUrl", "https://example.com/proof.png"));
        assertThat(r.body().get("status").asText()).isEqualTo("PREPARING");
        assertThat(r.body().get("paymentProofUrl").asText()).isEqualTo("https://example.com/proof.png");
    }

    @Test
    void staffWriteCourierNotesButCannotTouchTheCourierCost() throws Exception {
        long v = product("فستان", "9", "22", "أحمر", "M", 2);
        long id = staffOrder(v, 1);
        adminPost("/api/admin/orders/" + id + "/delivery", Map.of("deliveryCost", "2.50"));

        Res r = staffPost("/api/staff/orders/" + id + "/delivery", Map.of("deliveryNotes", "المندوب أبو علي", "deliveryCost", "0"));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("deliveryNotes").asText()).isEqualTo("المندوب أبو علي");
        assertThat(db.queryForObject("SELECT delivery_cost FROM orders WHERE id = ?", String.class, id)).isEqualTo("2.50");
    }

    @Test
    void staffUploadProofImagesIntoTheirOwnFolder() throws Exception {
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
        var res = mvc.perform(multipart("/api/staff/uploads/images")
                .file(new MockMultipartFile("file", "proof.png", "image/png", png))
                .header("Authorization", "Bearer " + token(STAFF_PHONE)))
            .andReturn().getResponse();
        assertThat(res.getStatus()).isEqualTo(200);
        assertThat(res.getContentAsString()).contains("proofs/");
    }

    // ------------------------------------------------------------------ delete requests

    @Test
    void staffDeleteIsARequestTheyCanFollow() throws Exception {
        long v = product("بلوزة", "5", "12", "أسود", "M", 3);
        long id = staffOrder(v, 1);

        Res r = staffPost("/api/staff/orders/" + id + "/delete", Map.of("reason", "طلب مكرر"));
        assertThat(r.body().get("deleted").asBoolean()).isFalse();
        assertThat(staffGet("/api/staff/orders/" + id).body().get("pendingDelete").get("reason").asText()).isEqualTo("طلب مكرر");
        assertThat(stock(v)).isEqualTo(2);    // nothing moves until the admin decides

        long approval = staffGet("/api/staff/requests").body().get(0).get("id").asLong();
        adminPost("/api/admin/approvals/" + approval + "/decision", Map.of("approve", false, "note", "الزبونة أكدت"));

        var mine = staffGet("/api/staff/requests").body().get(0);
        assertThat(mine.get("status").asText()).isEqualTo("REJECTED");
        assertThat(mine.get("decisionNote").asText()).isEqualTo("الزبونة أكدت");
        assertThat(staffGet("/api/staff/orders/" + id).status()).isEqualTo(200);
    }

    // ------------------------------------------------------------------ leave

    @Test
    void employeeRequestsAndWithdrawsTheirOwnLeave() throws Exception {
        Res r = staffPost("/api/staff/leave", Map.of("fromDate", TODAY.plusDays(3).toString(),
            "toDate", TODAY.plusDays(4).toString(), "reason", "سفر"));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("status").asText()).isEqualTo("PENDING");
        assertThat(r.body().get("days").asInt()).isEqualTo(2);
        long id = r.body().get("id").asLong();

        assertThat(staffPost("/api/staff/leave", Map.of("fromDate", TODAY.minusDays(1).toString(),
            "toDate", TODAY.toString())).status()).isEqualTo(400);
        assertThat(staffPost("/api/staff/leave", Map.of("fromDate", TODAY.plusDays(4).toString(),
            "toDate", TODAY.plusDays(6).toString())).status()).isEqualTo(409);

        // the admin sees it waiting
        assertThat(adminGet("/api/admin/leave?status=PENDING").body().size()).isEqualTo(1);

        assertThat(staffPost("/api/staff/leave/" + id + "/cancel", null).status()).isEqualTo(200);
        assertThat(staffGet("/api/staff/leave").body().size()).isZero();
    }

    @Test
    void decidedLeaveAndOtherPeoplesLeaveCannotBeWithdrawn() throws Exception {
        long other = createUser("EMPLOYEE", "Other", "0790000003");
        long theirs = db.queryForObject("""
            INSERT INTO leave_requests (employee_id, from_date, to_date) VALUES (?, ?, ?) RETURNING id
            """, Long.class, other, TODAY.plusDays(10), TODAY.plusDays(10));
        assertThat(staffPost("/api/staff/leave/" + theirs + "/cancel", null).status()).isEqualTo(404);
        assertThat(staffGet("/api/staff/leave").body().size()).isZero();

        long mine = staffPost("/api/staff/leave", Map.of("fromDate", TODAY.plusDays(1).toString(),
            "toDate", TODAY.plusDays(1).toString())).body().get("id").asLong();
        adminPost("/api/admin/leave/" + mine + "/decision", Map.of("approve", true));
        assertThat(staffPost("/api/staff/leave/" + mine + "/cancel", null).status()).isEqualTo(409);
    }

    // ------------------------------------------------------------------ home

    @Test
    void homeShowsTodaysShiftStaffNotesAndWorkload() throws Exception {
        int weekday = TODAY.getDayOfWeek().getValue() % 7;
        adminPut("/api/admin/employees/" + staffId + "/schedule", Map.of("shifts", List.of(
            Map.of("weekday", weekday, "startTime", "10:00", "endTime", "18:00"))));
        adminPost("/api/admin/notes", Map.of("body", "للفريق", "audience", "STAFF"));
        adminPost("/api/admin/notes", Map.of("body", "للجميع", "audience", "ALL"));
        adminPost("/api/admin/notes", Map.of("body", "للزبائن فقط", "audience", "CUSTOMERS"));
        long expired = adminPost("/api/admin/notes", Map.of("body", "قديمة", "audience", "STAFF")).body().get("id").asLong();
        db.update("UPDATE announcements SET expires_at = now() - interval '1 hour' WHERE id = ?", expired);

        long v = product("فستان", "9", "22", "أحمر", "M", 5);
        staffOrder(v, 1);
        createOrder("COD", v, 1);

        var home = staffGet("/api/staff/home").body();
        assertThat(home.get("fullName").asText()).isEqualTo("Test Staff");
        assertThat(home.get("todayShift").get("startTime").asText()).startsWith("10:00");
        assertThat(home.get("notes").findValuesAsText("body")).containsExactlyInAnyOrder("للفريق", "للجميع");
        assertThat(home.get("workload").get("preparing").asLong()).isEqualTo(2);
        assertThat(home.get("workload").get("myOrdersToday").asLong()).isEqualTo(1);
        assertThat(home.toString()).doesNotContain("hiredAt");   // the admin's private profile stays private
    }

    @Test
    void adminUsesStaffOrdersButNotTheEmployeeOnlyScreens() throws Exception {
        assertThat(adminGet("/api/staff/orders").status()).isEqualTo(200);
        assertThat(adminGet("/api/staff/home").status()).isEqualTo(403);
        assertThat(adminPost("/api/staff/leave", Map.of("fromDate", TODAY.plusDays(1).toString(),
            "toDate", TODAY.plusDays(1).toString())).status()).isEqualTo(403);
    }

    @Test
    void staffApiNeedsALoginAndCustomersAreKeptOut() throws Exception {
        assertThat(send(get("/api/staff/orders"), null, null).status()).isEqualTo(401);
        createUser("CUSTOMER", "زبونة", "0790000009");
        assertThat(send(get("/api/staff/orders"), null, token("0790000009")).status()).isEqualTo(403);
    }
}
