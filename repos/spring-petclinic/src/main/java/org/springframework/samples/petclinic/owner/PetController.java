package org.springframework.samples.petclinic.owner;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Controller
@RequestMapping("/owners/{ownerId}")
public class PetController {
    private final OwnerRepository owners;

    public PetController(OwnerRepository owners) {
        this.owners = owners;
    }

    @GetMapping("/pets/new")
    public String initCreationForm(@PathVariable("ownerId") int ownerId) {
        return "pets/createOrUpdatePetForm";
    }

    @PostMapping("/pets/new")
    public String processCreationForm(@PathVariable("ownerId") int ownerId, Pet pet) {
        Owner owner = owners.findById(ownerId).orElseThrow();
        owner.getPets().add(pet);
        owners.save(owner);
        return "redirect:/owners/{ownerId}";
    }
}
