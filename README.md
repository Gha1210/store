# Store – backend skeleton (step 1)

Spring Boot 3.5 + Java 21 + MariaDB 11 (MySQL-compatible, same as Hostinger) + Flyway.
Schema = `backend/src/main/resources/db/migration/V1__init.sql`. Never edit an applied migration; add `V3__...sql` instead.

## One-time setup (Mac, Intel)

```bash
# Homebrew packages
brew install openjdk@21 maven git node
# make macOS see this JDK (Intel Homebrew prefix is /usr/local)
sudo ln -sfn /usr/local/opt/openjdk@21/libexec/openjdk.jdk /Library/Java/JavaVirtualMachines/openjdk-21.jdk
echo 'export JAVA_HOME=$(/usr/libexec/java_home -v 21)' >> ~/.zshrc && source ~/.zshrc
java -version && mvn -version
```
Also install **Docker Desktop for Mac (Intel chip)**, then open it once.

## Run

```bash
docker compose up -d                 # starts MariaDB on :3307
cd backend && mvn spring-boot:run    # Flyway creates the tables on first start
curl http://localhost:8080/api/health
```
Expected: `{"status":"UP","db":"UP","tables":...}` (tables includes Flyway's own history table).

Inspect the DB with DBeaver: host `localhost`, port `3307`, db/user/password `store` (MariaDB).

## Tests
See [TESTING.md](TESTING.md): `mvn test` in `backend/` (needs Docker running) and `npm test` in `frontend/`.

## Git

```bash
git init && git add . && git commit -m "Backend skeleton"
```

## Next steps
2. Auth (users, roles, JWT)  3. Catalog + inventory  4. Orders  5. Dashboard queries  6. Frontend (Next.js)
