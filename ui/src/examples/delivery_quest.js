/**
 * @fileoverview Delivery Quest example workspace.
 *
 * Advanced multi-step quest with offer, objective, step tracking, completion, reward and abandon.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

export const deliveryQuest = {
  "blocks": {
    "languageVersion": 0,
    "blocks": [
      {
        "type": "npc_greeting",
        "fields": {
          "TEXT": "Greetings {entity}! I'm {name}, guild quartermaster.",
          "MS": 2000,
          "PROJECT_ID": "delivery_quest",
          "MODULE_ID": "main"
        },
        "inputs": {
          "CHOICES": {
            "block": {
              "type": "npc_choice",
              "fields": {
                "LABEL": "Tell me about the delivery mission."
              },
              "inputs": {
                "ACTIONS": {
                  "block": {
                    "type": "npc_quest_offer_advanced",
                    "fields": {
                      "QUEST_ID": "guild_delivery",
                      "OFFER_TEXT": "Deliver 3 Threns Ore (block 488) to this quartermaster in sector (1, 2, 3). Reward: 25 000 credits.",
                      "ACCEPT_LABEL": "I'll do it!",
                      "REFUSE_LABEL": "Not now.",
                      "STEP": 1
                    },
                    "inputs": {
                      "ACCEPTED": {
                        "block": {
                          "type": "npc_quest_objective",
                          "fields": {
                            "QUEST_ID": "guild_delivery",
                            "TEXT": "Collect 3 Threns Ore (block 488), travel to sector (1, 2, 3) and return here to hand them over."
                          }
                        }
                      },
                      "REFUSED": {
                        "block": {
                          "type": "npc_say",
                          "fields": {
                            "TEXT": "Come back when you're ready.",
                            "MS": 2000
                          }
                        }
                      },
                      "ALREADY_ACTIVE": {
                        "block": {
                          "type": "npc_say",
                          "fields": {
                            "TEXT": "Bring 3 Threns Ore (block 488) to this quartermaster in sector (1, 2, 3).",
                            "MS": 2000
                          }
                        }
                      },
                      "ALREADY_COMPLETE": {
                        "block": {
                          "type": "npc_quest_reward",
                          "fields": {
                            "SUCCESS": "Excellent work! Here's your payment and a reputation bonus.",
                            "CREDITS": 0,
                            "ITEM": 0,
                            "COUNT": 0,
                            "NPC_ID": "trading_guild",
                            "REP_DELTA": 15,
                            "FLAG_NAME": "delivery_done",
                            "FLAG_VALUE": "true",
                            "QUEST_ID": "guild_delivery",
                            "OPERATION_ID": "loyalty_reward"
                          },
                          "next": {
                            "block": {
                              "type": "npc_say",
                              "fields": {
                                "TEXT": "You've already completed this mission. Thank you, Commander!",
                                "MS": 2000
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              },
              "next": {
                "block": {
                  "type": "npc_choice",
                  "fields": {
                    "LABEL": "I'm ready to hand over the ore."
                  },
                  "inputs": {
                    "ACTIONS": {
                      "block": {
                        "type": "npc_quest_require_status",
                        "fields": {
                          "QUEST_ID": "guild_delivery",
                          "STATUS": "active"
                        },
                        "inputs": {
                          "THEN": {
                            "block": {
                              "type": "npc_quest_require_step",
                              "fields": {
                                "QUEST_ID": "guild_delivery",
                                "OP": ">=",
                                "STEP": 2
                              },
                              "inputs": {
                                "THEN": {
                                  "block": {
                                    "type": "npc_quest_complete",
                                    "fields": {
                                      "QUEST_ID": "guild_delivery",
                                      "REWARD_CREDITS": 25000,
                                      "REWARD_ITEM": 0,
                                      "REWARD_COUNT": 0
                                    },
                                    "next": {
                                      "block": {
                                        "type": "npc_quest_reward",
                                        "fields": {
                                          "SUCCESS": "Excellent work! Here's your payment and a reputation bonus.",
                                          "CREDITS": 0,
                                          "ITEM": 0,
                                          "COUNT": 0,
                                          "NPC_ID": "trading_guild",
                                          "REP_DELTA": 15,
                                          "FLAG_NAME": "delivery_done",
                                          "FLAG_VALUE": "true",
                                          "QUEST_ID": "guild_delivery",
                                          "OPERATION_ID": "loyalty_reward"
                                        }
                                      }
                                    }
                                  }
                                },
                                "ELSE": {
                                  "block": {
                                    "type": "npc_check_custom_condition",
                                    "fields": {
                                      "EXPR": "dialogObject:getEntity() ~= nil and dialogObject:getEntity():getCurrentSector() ~= nil and dialogObject:getEntity():getCurrentSector().x == 1 and dialogObject:getEntity():getCurrentSector().y == 2 and dialogObject:getEntity():getCurrentSector().z == 3"
                                    },
                                    "inputs": {
                                      "THEN": {
                                        "block": {
                                          "type": "npc_take_item",
                                          "fields": {
                                            "ITEM_TYPE": 488,
                                            "COUNT": 3,
                                            "QUEST_ID": "guild_delivery",
                                            "OPERATION_ID": "ore_handover",
                                            "STEP": 2
                                          },
                                          "inputs": {
                                            "THEN": {
                                              "block": {
                                                "type": "npc_quest_complete",
                                                "fields": {
                                                  "QUEST_ID": "guild_delivery",
                                                  "REWARD_CREDITS": 25000,
                                                  "REWARD_ITEM": 0,
                                                  "REWARD_COUNT": 0
                                                },
                                                "next": {
                                                  "block": {
                                                    "type": "npc_quest_reward",
                                                    "fields": {
                                                      "SUCCESS": "Excellent work! Here's your payment and a reputation bonus.",
                                                      "CREDITS": 0,
                                                      "ITEM": 0,
                                                      "COUNT": 0,
                                                      "NPC_ID": "trading_guild",
                                                      "REP_DELTA": 15,
                                                      "FLAG_NAME": "delivery_done",
                                                      "FLAG_VALUE": "true",
                                                      "QUEST_ID": "guild_delivery",
                                                      "OPERATION_ID": "loyalty_reward"
                                                    }
                                                  }
                                                }
                                              }
                                            },
                                            "ELSE": {
                                              "block": {
                                                "type": "npc_say",
                                                "fields": {
                                                  "TEXT": "Bring 3 Threns Ore (block 488). Nothing has been delivered yet.",
                                                  "MS": 2000
                                                }
                                              }
                                            }
                                          }
                                        }
                                      },
                                      "ELSE": {
                                        "block": {
                                          "type": "npc_say",
                                          "fields": {
                                            "TEXT": "Travel to sector (1, 2, 3) before handing over the ore. These are sector coordinates.",
                                            "MS": 2000
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              }
                            }
                          },
                          "ELSE": {
                            "block": {
                              "type": "npc_say",
                              "fields": {
                                "TEXT": "You don't have an active delivery mission.",
                                "MS": 2000
                              }
                            }
                          }
                        }
                      }
                    }
                  },
                  "next": {
                    "block": {
                      "type": "npc_choice",
                      "fields": {
                        "LABEL": "I need to abandon the mission."
                      },
                      "inputs": {
                        "ACTIONS": {
                          "block": {
                            "type": "npc_quest_require_status",
                            "fields": {
                              "QUEST_ID": "guild_delivery",
                              "STATUS": "active"
                            },
                            "inputs": {
                              "THEN": {
                                "block": {
                                  "type": "npc_confirm",
                                  "fields": {
                                    "TEXT": "Are you sure? You will lose all progress.",
                                    "MS": 2500,
                                    "YES_LABEL": "Yes, abandon.",
                                    "NO_LABEL": "No, I'll finish it."
                                  },
                                  "inputs": {
                                    "YES": {
                                      "block": {
                                        "type": "npc_quest_fail",
                                        "fields": {
                                          "QUEST_ID": "guild_delivery"
                                        }
                                      }
                                    }
                                  }
                                }
                              },
                              "ELSE": {
                                "block": {
                                  "type": "npc_say",
                                  "fields": {
                                    "TEXT": "You don't have an active mission to abandon.",
                                    "MS": 2000
                                  }
                                }
                              }
                            }
                          }
                        }
                      },
                      "next": {
                        "block": {
                          "type": "npc_goback",
                          "fields": {
                            "LABEL": "Goodbye."
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        },
        "x": 30,
        "y": 30
      }
    ]
  }
};
