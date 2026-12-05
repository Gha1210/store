package com.store.staff;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.store.IntegrationTest;
import com.store.security.AuthUser;
import com.store.staff.StaffDtos.LeaveCreate;
import com.store.user.Role;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class StaffIT extends IntegrationTest {

    @Autowired StaffService staff;

    private Map<String, Object> newEmployee(String phone) {
        return Map.of("fullName", "سلمى", "phone", phone, "password", "first-pass-1", "hiredAt", "2026-01-15");
    }

    private Res login(String phone, String password) throws Exception {
        return send(post("/api/auth/login"), Map.of("phone", phone, "password", password), null);
    }

    private long createEmployee(String phone) throws Exception {
        Res r = adminPost("/api/admin/employees", newEmployee(phone));
        assertThat(r.status()).as(String.valueOf(r.body())).isEqualTo(200);
        return r.body().get("id").asLong();
    }

    @Test
    void adminCreatesAnEmployeeWhoCanLogIn() throws Exception {
        Res r = adminPost("/api/admin/employees", newEmployee("٠٧٨٥٥٥٥٥٥٥"));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("phone").asText()).isEqualTo("0785555555");
        assertThat(r.body().get("status").asText()).isEqualTo("ACTIVE");
        assertThat(r.body().get("hiredAt").asText()).isEqualTo("2026-01-15");
        Res l = login("0785555555", "first-pass-1");
        assertThat(l.status()).isEqualTo(200);
        assertThat(l.body().get("role").asText()).isEqualTo("EMPLOYEE");
    }

    @Test
    void listShowsEmployeesOnlyNeverAdmins() throws Exception {
        createEmployee("0785555555");
        Res list = adminGet("/api/admin/employees");
        assertThat(list.body()).hasSize(2);   // the base employee + the new one
        list.body().forEach(e -> assertThat(e.get("id").asLong()).isNotEqualTo(adminId));
        assertThat(adminGet("/api/admin/employees/" + adminId).status()).isEqualTo(404);
        assertThat(adminPost("/api/admin/employees/" + adminId + "/status", Map.of("status", "BLOCKED")).status())
            .isEqualTo(404);
    }

    @Test
    void phoneMustBeValidAndUnused() throws Exception {
        assertThat(adminPost("/api/admin/employees", newEmployee("12345")).error()).contains("07XXXXXXXX");
        Res taken = adminPost("/api/admin/employees", newEmployee(ADMIN_PHONE));
        assertThat(taken.status()).isEqualTo(409);
        assertThat(taken.error()).isEqualTo("رقم الهاتف مستخدم لحساب آخر");
        assertThat(adminPut("/api/admin/employees/" + staffId,
            Map.of("fullName", "x", "phone", ADMIN_PHONE)).status()).isEqualTo(409);
        // keeping your own number is fine
        assertThat(adminPut("/api/admin/employees/" + staffId,
            Map.of("fullName", "اسم جديد", "phone", STAFF_PHONE, "notes", "مسائي")).status()).isEqualTo(200);
    }

    @Test
    void passwordNeedsEightCharacters() throws Exception {
        var body = new java.util.HashMap<>(newEmployee("0785555555"));
        body.put("password", "short");
        Res r = adminPost("/api/admin/employees", body);
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.error()).contains("أقصر").contains("8");
    }

    @Test
    void blockingCutsAccessImmediatelyAndUnblockingRestoresIt() throws Exception {
        String t = token(STAFF_PHONE);
        adminPost("/api/admin/employees/" + staffId + "/status", Map.of("status", "BLOCKED"));
        assertThat(send(get("/api/auth/me"), null, t).status()).isEqualTo(401);
        assertThat(login(STAFF_PHONE, PASSWORD).status()).isEqualTo(403);   // "your account is blocked"
        adminPost("/api/admin/employees/" + staffId + "/status", Map.of("status", "ACTIVE"));
        assertThat(login(STAFF_PHONE, PASSWORD).status()).isEqualTo(200);
        assertThat(adminPost("/api/admin/employees/" + staffId + "/status", Map.of("status", "DISABLED")).status())
            .isEqualTo(400);
    }

    @Test
    void passwordReset() throws Exception {
        assertThat(adminPost("/api/admin/employees/" + staffId + "/password", Map.of("password", "brand-new-pass")).status())
            .isEqualTo(200);
        assertThat(login(STAFF_PHONE, PASSWORD).status()).isEqualTo(401);
        assertThat(login(STAFF_PHONE, "brand-new-pass").status()).isEqualTo(200);
    }

    @Test
    void deleteIsSoftKeepsOrdersAndFreesThePhone() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long order = createOrder("COD", v, 1);
        db.update("UPDATE orders SET created_by = ? WHERE id = ?", staffId, order);

        assertThat(adminPost("/api/admin/employees/" + staffId + "/delete", null).status()).isEqualTo(200);
        assertThat(adminGet("/api/admin/employees").body()).isEmpty();
        assertThat(login(STAFF_PHONE, PASSWORD).status()).isEqualTo(401);
        assertThat(adminGet("/api/admin/orders/" + order).body().get("createdByName").asText()).isEqualTo("Test Staff");
        // the number can go to a new person
        assertThat(adminPost("/api/admin/employees", newEmployee(STAFF_PHONE)).status()).isEqualTo(200);
    }

    @Test
    void weeklyScheduleIsReplacedAsAWhole() throws Exception {
        Res r = adminPut("/api/admin/employees/" + staffId + "/schedule", Map.of("shifts", List.of(
            Map.of("weekday", 6, "startTime", "10:00", "endTime", "18:00"),
            Map.of("weekday", 0, "startTime", "12:00", "endTime", "20:00"))));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("schedule")).hasSize(2);
        assertThat(r.body().get("schedule").get(0).get("weekday").asInt()).isEqualTo(6);   // Saturday first

        adminPut("/api/admin/employees/" + staffId + "/schedule", Map.of("shifts", List.of(
            Map.of("weekday", 1, "startTime", "09:00", "endTime", "13:30"))));
        assertThat(adminGet("/api/admin/employees/" + staffId).body().get("schedule")).hasSize(1);
    }

    @Test
    void scheduleRejectsBadShifts() throws Exception {
        String path = "/api/admin/employees/" + staffId + "/schedule";
        assertThat(adminPut(path, Map.of("shifts", List.of(Map.of("weekday", 1, "startTime", "18:00", "endTime", "10:00"))))
            .error()).contains("بعد وقت البداية");
        assertThat(adminPut(path, Map.of("shifts", List.of(
            Map.of("weekday", 1, "startTime", "09:00", "endTime", "12:00"),
            Map.of("weekday", 1, "startTime", "13:00", "endTime", "17:00")))).error()).contains("مرة واحدة");
        assertThat(adminPut(path, Map.of("shifts", List.of(Map.of("weekday", 7, "startTime", "09:00", "endTime", "12:00"))))
            .status()).isEqualTo(400);
    }

    // ------------------------------------------------------------------ leave

    @Test
    void employeeRequestsLeaveAndAdminDecides() throws Exception {
        LocalDate start = LocalDate.now(ZoneId.of("Asia/Amman")).plusDays(3);
        var req = staff.requestLeave(staffId, new LeaveCreate(start, start.plusDays(1), "سفر"));
        assertThat(req.status()).isEqualTo("PENDING");
        assertThat(req.days()).isEqualTo(2);

        Res pending = adminGet("/api/admin/leave?status=PENDING");
        assertThat(pending.body()).hasSize(1);
        assertThat(pending.body().get(0).get("employeeName").asText()).isEqualTo("Test Staff");

        Res ok = adminPost("/api/admin/leave/" + req.id() + "/decision", Map.of("approve", true, "note", "تمام"));
        assertThat(ok.body().get("status").asText()).isEqualTo("APPROVED");
        assertThat(ok.body().get("decidedByName").asText()).isEqualTo("Test Admin");
        assertThat(adminPost("/api/admin/leave/" + req.id() + "/decision", Map.of("approve", false)).status()).isEqualTo(409);
        assertThat(adminGet("/api/admin/employees/" + staffId).body().get("currentLeave").get("id").asLong()).isEqualTo(req.id());
    }

    @Test
    void leaveCannotOverlapOrRunBackwardsOrBeTooLong() throws Exception {
        String path = "/api/admin/employees/" + staffId + "/leave";
        assertThat(adminPost(path, Map.of("fromDate", "2026-05-01", "toDate", "2026-05-03")).body().get("status").asText())
            .isEqualTo("APPROVED");
        assertThat(adminPost(path, Map.of("fromDate", "2026-05-03", "toDate", "2026-05-04")).error()).contains("نفس الأيام");
        assertThat(adminPost(path, Map.of("fromDate", "2026-06-05", "toDate", "2026-06-01")).error()).contains("قبل بدايتها");
        assertThat(adminPost(path, Map.of("fromDate", "2026-07-01", "toDate", "2026-09-30")).error()).contains("أطول");
    }

    @Test
    void employeesCannotRequestLeaveInThePast() {
        LocalDate yesterday = LocalDate.now(ZoneId.of("Asia/Amman")).minusDays(1);
        org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> staff.requestLeave(staffId, new LeaveCreate(yesterday, yesterday, null))).hasMessageContaining("مضى");
    }

    @Test
    void deletingAnEmployeeRejectsTheirPendingLeave() throws Exception {
        LocalDate start = LocalDate.now(ZoneId.of("Asia/Amman")).plusDays(3);
        var req = staff.requestLeave(staffId, new LeaveCreate(start, start, null));
        staff.delete(staffId, new AuthUser(adminId, Role.ADMIN));
        assertThat(db.queryForObject("SELECT status FROM leave_requests WHERE id = ?", String.class, req.id()))
            .isEqualTo("REJECTED");
    }

    @Test
    void staffScreensAreAdminOnly() throws Exception {
        assertThat(staffGet("/api/admin/employees").status()).isEqualTo(403);
        assertThat(staffGet("/api/admin/leave").status()).isEqualTo(403);
    }
}
