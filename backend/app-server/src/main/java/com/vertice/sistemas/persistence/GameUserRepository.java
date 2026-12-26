package com.vertice.sistemas.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface GameUserRepository extends JpaRepository<GameUserEntity, String> {
    Optional<GameUserEntity> findByEmailIgnoreCase(String email);
}
