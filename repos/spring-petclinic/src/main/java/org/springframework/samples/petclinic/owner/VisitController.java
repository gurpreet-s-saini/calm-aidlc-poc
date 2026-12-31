package org.springframework.samples.petclinic.owner;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Controller
public class VisitController {
    private final OwnerRepository owners;

    public VisitController(OwnerRepository owners) {
        this.owners = owners;
    }

    @GetMapping("/owners/{ownerId}/pets/{petId}/visits/new")
    public String initNewVisitForm(@PathVariable("ownerId") int ownerId, @PathVariable("petId") int petId) {
        return "pets/createOrUpdateVisitForm";
    }

    @PostMapping("/owners/{ownerId}/pets/{petId}/visits/new")
    public String processNewVisitForm(@PathVariable("ownerId") int ownerId, @PathVariable("petId") int petId, Visit visit) {
        Owner owner = owners.findById(ownerId).orElseThrow();
        owners.save(owner);
        return "redirect:/owners/{ownerId}";
    }
}
