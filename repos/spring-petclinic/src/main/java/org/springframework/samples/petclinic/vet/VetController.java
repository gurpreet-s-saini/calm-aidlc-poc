package org.springframework.samples.petclinic.vet;

import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseBody;
import java.util.List;

@Controller
public class VetController {
    private final VetRepository vets;

    public VetController(VetRepository vets) {
        this.vets = vets;
    }

    @GetMapping("/vets.html")
    public String showVetList(Model model) {
        model.addAttribute("listVets", vets.findAll());
        return "vets/vetList";
    }

    @GetMapping("/vets")
    public @ResponseBody List<Vet> showResourcesVetList() {
        return vets.findAll();
    }
}
