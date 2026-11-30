package com.store.security;

import com.store.user.UserRepository;
import com.store.user.UserStatus;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Reads "Authorization: Bearer <token>". The user is re-checked in the database on every
 * request, so a blocked or deleted employee loses access immediately, not when the token expires.
 */
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtService jwt;
    private final UserRepository users;

    public JwtAuthFilter(JwtService jwt, UserRepository users) {
        this.jwt = jwt;
        this.users = users;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String header = req.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            try {
                AuthUser fromToken = jwt.parse(header.substring(7));
                users.findById(fromToken.id())
                    .filter(u -> u.getStatus() == UserStatus.ACTIVE && u.getDeletedAt() == null)
                    .ifPresent(u -> {
                        var principal = new AuthUser(u.getId(), u.getRole());   // role from DB, not from token
                        var auth = new UsernamePasswordAuthenticationToken(principal, null,
                            List.of(new SimpleGrantedAuthority("ROLE_" + u.getRole().name())));
                        SecurityContextHolder.getContext().setAuthentication(auth);
                    });
            } catch (JwtException | IllegalArgumentException e) {
                // invalid or expired token: request continues as anonymous and gets a 401
            }
        }
        chain.doFilter(req, res);
    }
}
