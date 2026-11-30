# Step 1: login and roles

Copy everything in this zip over your `store/` folder (it replaces `backend/pom.xml` and
`backend/src/main/resources/application.yml` and adds new Java files).

## Run (local database)

In the Terminal tab where you run the backend (values below are examples, choose your own):

    cd ~/projects/store && docker compose up -d
    cd backend
    export JWT_SECRET=$(openssl rand -base64 48)
    export ADMIN_PHONE=07XXXXXXXX
    export ADMIN_PASSWORD='a-long-password-you-choose'
    export ADMIN_NAME='Your name'
    mvn spring-boot:run

Look for: `First admin created for phone ...` and `Started StoreApplication`.
Note: a new JWT_SECRET each time logs everyone out. For a stable one, save the value once and reuse it.

## Test (second Terminal tab)

    # 1. Without login: expect 401
    curl -i localhost:8080/api/admin/ping

    # 2. Wrong password: expect 401 "Invalid phone or password"
    curl -i -X POST localhost:8080/api/auth/login -H 'Content-Type: application/json' \
      -d '{"phone":"07XXXXXXXX","password":"wrong"}'

    # 3. Login: returns a token
    curl -s -X POST localhost:8080/api/auth/login -H 'Content-Type: application/json' \
      -d '{"phone":"07XXXXXXXX","password":"YOUR_PASSWORD"}'

    # 4. Use the token: expect {"ok":true,"area":"admin"}
    TOKEN=paste-the-token-here
    curl -s localhost:8080/api/admin/ping -H "Authorization: Bearer $TOKEN"
    curl -s localhost:8080/api/auth/me    -H "Authorization: Bearer $TOKEN"
