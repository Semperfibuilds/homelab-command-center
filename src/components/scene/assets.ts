// SPDX-License-Identifier: MIT
export const OFFICE_ASSETS = {
  skylineDesktop: "/office/skyline/manhattan-360-8192.jpg",
  skylinePhone: "/office/skyline/manhattan-360-4096.jpg",
  hdri: "/office/hdri/lebombo_1k.hdr",

  // Character
  robot: "/office/characters/optimus-style-robot.glb",

  // Desks
  deskMetal: "/office/models/metal_office_desk.glb",
  deskWalnut: "/office/models/desk_walnut.glb",
  deskExecutiveL: "/office/models/desk_executive_l.glb",
  deskStanding: "/office/models/desk_standing.glb",
  deskWhite: "/office/models/desk_white.glb",

  // Chairs
  chairExecutive: "/office/models/chair_executive_black.glb",
  chairMesh: "/office/models/chair_mesh_office.glb",
  chairWhiteTask: "/office/models/chair_white_task.glb",
  chairConference: "/office/models/conference_chair_upholstered.glb",
  chairLeatherLounge: "/office/models/chair_leather_lounge.glb",
  stoolGrey: "/office/models/stool_grey.glb",

  // Conference Room
  conferenceTable: "/office/models/conference_table.glb",
  monitorTv: "/office/models/monitor_tv.glb",
  whiteboard: "/office/models/whiteboard.glb",
  whiteboardMemo: "/office/models/whiteboard_memo.glb",

  // Lounge
  sofaCognac: "/office/models/sofa_leather_cognac.glb",
  sofaCharcoal: "/office/models/sofa_charcoal.glb",
  ottoman: "/office/models/ottoman.glb",
  coffeeTableRound: "/office/models/coffee_table_round.glb",
  marbleSideTable: "/office/models/marble_side_table.glb",
  floorLampBrass: "/office/models/floor_lamp_brass.glb",
  pillowVelvet: "/office/models/pillow_velvet.glb",

  // Coffee Bar / Pantry
  coffeeStation: "/office/models/coffee_station.glb",
  sideboardWood: "/office/models/sideboard_wood.glb",
  coffeeMachine: "/office/models/coffee_machine.glb",
  coffeeMachineAlt: "/office/models/coffee_machine_alt.glb",
  kettle: "/office/models/kettle.glb",
  fruitBowl: "/office/models/fruit_bowl.glb",
  refrigerator: "/office/models/refrigerator.glb",

  // Storage, Dividers, Rugs
  bookshelf: "/office/models/bookshelf_wood_metal.glb",
  filingCabinet: "/office/models/filing_cabinet.glb",
  printer: "/office/models/printer.glb",
  partition: "/office/models/partition.glb",
  rugInterlocking: "/office/models/rug_interlocking.glb",
  rugJute: "/office/models/rug_jute.glb",
  rugMoss: "/office/models/rug_moss.glb",

  // Plants
  plant: "/office/models/potted_plant_04.glb",
  calathea: "/office/models/calathea_orbifolia_01.glb",
  plantTallReal: "/office/models/plant_tall_real.glb",
  plantDracena: "/office/models/plant_dracena.glb",
  plantTallWhite: "/office/models/plant_tall_white_planter.glb",
  plantSmall: "/office/models/plant_small.glb",
  flowersWhite: "/office/models/flowers_white.glb",

  // Desk Clutter & Decor
  lamp: "/office/models/desk_lamp_arm_01.glb",
  laptop: "/office/models/laptop.glb",
  keyboard: "/office/models/keyboard.glb",
  mouse: "/office/models/mouse.glb",
  notebook: "/office/models/notebook.glb",
  papers: "/office/models/papers.glb",
  coffeeCup: "/office/models/coffee_cup.glb",
  stationery: "/office/models/stationery.glb",
  books: "/office/models/books.glb",
  booksSet: "/office/models/books_set.glb",
  trashBin: "/office/models/trash_bin.glb",

  // PBR Textures
  woodHerringbone: {
    color: "/office/textures/wood_herringbone/color.jpg",
    normal: "/office/textures/wood_herringbone/normal.jpg",
    arm: "/office/textures/wood_herringbone/arm.jpg",
  },
  woodWalnut: {
    color: "/office/textures/wood_walnut/color.jpg",
    normal: "/office/textures/wood_walnut/normal.jpg",
    arm: "/office/textures/wood_walnut/arm.jpg",
  },
  terrazzo: {
    color: "/office/textures/terrazzo/color.jpg",
    normal: "/office/textures/terrazzo/normal.jpg",
    roughness: "/office/textures/terrazzo/roughness.jpg",
  },
  marbleWhite: {
    color: "/office/textures/marble_white/color.jpg",
    normal: "/office/textures/marble_white/normal.jpg",
    roughness: "/office/textures/marble_white/roughness.jpg",
  },
  fabricNeutral: {
    color: "/office/textures/fabric_neutral/color.jpg",
    normal: "/office/textures/fabric_neutral/normal.jpg",
    roughness: "/office/textures/fabric_neutral/roughness.jpg",
  },
  carpet: {
    color: "/office/textures/carpet/color.webp",
    normal: "/office/textures/carpet/normal.webp",
    roughness: "/office/textures/carpet/roughness.webp",
  },
  stone: {
    color: "/office/textures/facade_stone/color.webp",
    normal: "/office/textures/facade_stone/normal.webp",
    arm: "/office/textures/facade_stone/arm.webp",
  },
  metal: {
    color: "/office/textures/metal/color.webp",
    normal: "/office/textures/metal/normal.webp",
    roughness: "/office/textures/metal/roughness.webp",
    metalness: "/office/textures/metal/metalness.webp",
  },
} as const;

export interface AssetCreditGroup {
  category: string;
  author: string;
  sourceLabel: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  items: string;
  changes?: string;
}

export const OFFICE_ASSET_CREDITS: readonly AssetCreditGroup[] = [
  {
    category: "Humanoid Robot",
    author: "Quaternius (original rig & animations); custom shell prepared for Homelab Command Center",
    sourceLabel: "Quaternius Universal Animation Library",
    sourceUrl: "https://quaternius.itch.io/universal-animation-library",
    license: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    items: "Humanoid robot (characters/optimus-style-robot.glb)",
    changes:
      "Replaced mannequin body with smooth white shell, black joints, and glossy faceplate while preserving the 53-joint rig and 9 animations.",
  },
  {
    category: "Office Furniture, Sofas, Rugs & Lighting",
    author: "Amazon.com (Amazon Berkeley Objects, Collins et al., 2022)",
    sourceLabel: "Amazon Berkeley Objects",
    sourceUrl: "https://amazon-berkeley-objects.s3.amazonaws.com/index.html",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    items:
      "Walnut, white, standing & L-shaped desks; executive, mesh, task, conference & leather lounge chairs; cognac & charcoal sofas; oak conference table; bar stools; wood/metal bookcase; sideboard; interlocking, jute & moss rugs; marble side table; brass arc floor lamp; velvet pillow; memo whiteboard.",
    changes:
      "Converted to self-contained standard GLB, merged meshes, simplified geometry, resized textures, centered origin at base.",
  },
  {
    category: "Office Equipment & Desk Accessories",
    author: "NVIDIA (SimReady Assets)",
    sourceLabel: "NVIDIA SimReady Assets",
    sourceUrl: "https://huggingface.co/datasets/nvidia/simready-assets",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    items:
      "Coffee station counter, wall TV display, printer, filing cabinet, keyboard, mouse, notebook, paper stack, office trash bin.",
    changes:
      "Converted to self-contained standard GLB, simplified geometry, resized textures, centered origin at base.",
  },
  {
    category: "Pantry Appliances & Decor",
    author: "Lightwheel (Kitchen Assets), via UT Austin RoboCasa365",
    sourceLabel: "RoboCasa",
    sourceUrl: "https://github.com/robocasa/robocasa",
    license: "Apache-2.0",
    licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
    items:
      "Espresso & coffee machines, electric kettle, refrigerator, fruit bowl, white flowers vase, small desk plant.",
    changes:
      "Converted to self-contained standard GLB, simplified geometry, resized textures, centered origin at base.",
  },
  {
    category: "Whiteboards, Laptop, Partitions, Books & Plants",
    author:
      "tboiston, Aullwen, Mahbobe, AK STUDIO, VR.Space, isnainul, Asia Matusik, DevonCarlson (Objaverse 1.0)",
    sourceLabel: "Objaverse 1.0 / Sketchfab",
    sourceUrl: "https://huggingface.co/datasets/allenai/objaverse",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    items:
      "Whiteboard, laptop, decorative partition screen, coffee cup, book sets, dracaena & tall white-planter house plants.",
    changes:
      "Converted to self-contained standard GLB, resized textures, centered origin at base.",
  },
  {
    category: "Poly Haven & ambientCG Models, HDRI & PBR Textures",
    author:
      "Poly Haven (Rico Cilliers, Ulan Cabanilla, Caspian Fortune, Mateusz Sadek, PierreB3D, Jenelle van Heerden, Sergej Majboroda, Greg Zaal, James Ray Cock, Rob Tuytel, Yann Kervran, Kuutti Siitonen, Charlotte Baglioni) & ambientCG (Lennart Demes)",
    sourceLabel: "Poly Haven & ambientCG",
    sourceUrl: "https://polyhaven.com/",
    license: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    items:
      "Round coffee table, tufted ottoman, tall potted plant, stationery, metal desk, desk lamp, calathea & potted plants, lebombo HDRI, herringbone & walnut wood, terrazzo, white marble, neutral fabric, carpet, stone & metal textures.",
  },
] as const;
