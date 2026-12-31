package org.springframework.samples.petclinic.owner;

import jakarta.persistence.*;
import java.time.LocalDate;

@Entity
@Table(name = "visits")
public class Visit {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;
    private LocalDate date = LocalDate.now();
    private String description;

    public Integer getId() { return id; }
    public LocalDate getDate() { return date; }
    public String getDescription() { return description; }
}
