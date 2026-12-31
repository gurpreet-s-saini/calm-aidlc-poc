package org.springframework.samples.petclinic.owner;

import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;

@Controller
public class OwnerController {
    private final OwnerRepository owners;

    public OwnerController(OwnerRepository owners) {
        this.owners = owners;
    }

    @GetMapping("/owners/find")
    public String initFindForm() {
        return "owners/findOwners";
    }

    @GetMapping("/owners")
    public String processFindForm(@RequestParam(defaultValue = "") String lastName, Model model) {
        model.addAttribute("listOwners", owners.findAll());
        return "owners/ownersList";
    }

    @GetMapping("/owners/{ownerId}")
    public String showOwner(@PathVariable("ownerId") int ownerId, Model model) {
        Owner owner = owners.findById(ownerId).orElseThrow();
        model.addAttribute("owner", owner);
        return "owners/ownerDetails";
    }

    @PostMapping("/owners/new")
    public String processCreationForm(Owner owner) {
        owners.save(owner);
        return "redirect:/owners/" + owner.getId();
    }
}
