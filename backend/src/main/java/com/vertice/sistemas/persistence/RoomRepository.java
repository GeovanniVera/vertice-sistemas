package com.vertice.sistemas.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface RoomRepository extends JpaRepository<RoomEntity, String> {
    List<RoomEntity> findByOwnerUserIdOrderByUpdatedAtDesc(String ownerUserId);
}
