/**
 * @fileoverview Guild Faction Hub example workspace.
 *
 * Very advanced: conditional greeting by reputation, daily cooldown reward, multi-step quest, vault access with AND condition, world state events, conversation state and live stats.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

export const guildFactionHub = {
  "blocks": {
    "languageVersion": 0,
    "blocks": [
      {
        "type": "npc_cond_greeting",
        "fields": {
          "TEXT_THEN": "Welcome back, Commander {entity}! The guild salutes you.",
          "MS_THEN": 2000,
          "TEXT_ELSE": "Halt, stranger. You are not yet known to this guild.",
          "MS_ELSE": 2000,
          "PROJECT_ID": "guild_faction_hub",
          "MODULE_ID": "main"
        },
        "inputs": {
          "COND": {
            "block": {
              "type": "npc_cond_rep",
              "fields": {
                "NPC_ID": "trading_guild",
                "OP": ">=",
                "VALUE": 50
              }
            }
          },
          "CHOICES_THEN": {
            "block": {
              "type": "npc_choice",
              "fields": {
                "LABEL": "What do you have for me today?"
              },
              "inputs": {
                "ACTIONS": {
                  "block": {
                    "type": "npc_say_menu",
                    "fields": {
                      "TEXT": "I have several things for you today, Commander.",
                      "MS": 2000
                    },
                    "inputs": {
                      "CHOICES": {
                        "block": {
                          "type": "npc_choice",
                          "fields": {
                            "LABEL": "[Daily] Collect loyalty bonus."
                          },
                          "inputs": {
                            "ACTIONS": {
                              "block": {
                                "type": "npc_check_cooldown",
                                "fields": {
                                  "ACTION_ID": "hub_daily_bonus",
                                  "STATE": "expired"
                                },
                                "inputs": {
                                  "THEN": {
                                    "block": {
                                      "type": "npc_quest_start",
                                      "fields": {
                                        "QUEST_ID": "hub_daily_bonus",
                                        "STEP": 1
                                      },
                                      "next": {
                                        "block": {
                                          "type": "npc_quest_reward",
                                          "fields": {
                                            "SUCCESS": "Daily bonus: 10 000 credits and +5 reputation!",
                                            "CREDITS": 10000,
                                            "ITEM": 0,
                                            "COUNT": 0,
                                            "NPC_ID": "trading_guild",
                                            "REP_DELTA": 5,
                                            "FLAG_NAME": "",
                                            "FLAG_VALUE": "true",
                                            "QUEST_ID": "hub_daily_bonus",
                                            "OPERATION_ID": "loyalty_reward"
                                          },
                                          "next": {
                                            "block": {
                                              "type": "npc_quest_complete",
                                              "fields": {
                                                "QUEST_ID": "hub_daily_bonus",
                                                "REWARD_CREDITS": 0,
                                                "REWARD_ITEM": 0,
                                                "REWARD_COUNT": 0
                                              },
                                              "next": {
                                                "block": {
                                                  "type": "npc_cooldown_set",
                                                  "fields": {
                                                    "ACTION_ID": "hub_daily_bonus",
                                                    "DURATION_SEC": 86400
                                                  },
                                                  "next": {
                                                    "block": {
                                                      "type": "npc_say",
                                                      "fields": {
                                                        "TEXT": "Daily bonus: 10 000 credits and +5 reputation!",
                                                        "MS": 2000
                                                      }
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
                                  "ELSE": {
                                    "block": {
                                      "type": "npc_get_cooldown_remaining",
                                      "fields": {
                                        "ACTION_ID": "hub_daily_bonus",
                                        "TEXT": "Already collected. Come back in %s seconds."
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
                                "LABEL": "The ore survey mission."
                              },
                              "inputs": {
                                "ACTIONS": {
                                  "block": {
                                    "type": "npc_quest_offer_advanced",
                                    "fields": {
                                      "QUEST_ID": "ore_survey",
                                      "OFFER_TEXT": "Report a Threns Ore sample (block 488) from sector (1, 2, 4). Reward: 15 000 cr + 10 reputation. You keep the sample.",
                                      "ACCEPT_LABEL": "I'll do it.",
                                      "REFUSE_LABEL": "Not now.",
                                      "STEP": 1
                                    },
                                    "inputs": {
                                      "ACCEPTED": {
                                        "block": {
                                          "type": "npc_quest_objective",
                                          "fields": {
                                            "QUEST_ID": "ore_survey",
                                            "TEXT": "Carry at least one Threns Ore (block 488), travel to sector (1, 2, 4), then contact this guild hub again to report the sample."
                                          },
                                          "next": {
                                            "block": {
                                              "type": "npc_set_conv_state",
                                              "fields": {
                                                "STATE": "on_ore_survey"
                                              }
                                            }
                                          }
                                        }
                                      },
                                      "REFUSED": {
                                        "block": {
                                          "type": "npc_say",
                                          "fields": {
                                            "TEXT": "Mission available whenever you're ready.",
                                            "MS": 2000
                                          }
                                        }
                                      },
                                      "ALREADY_ACTIVE": {
                                        "block": {
                                          "type": "npc_quest_require_step",
                                          "fields": {
                                            "QUEST_ID": "ore_survey",
                                            "OP": ">=",
                                            "STEP": 2
                                          },
                                          "inputs": {
                                            "THEN": {
                                              "block": {
                                                "type": "npc_quest_complete",
                                                "fields": {
                                                  "QUEST_ID": "ore_survey",
                                                  "REWARD_CREDITS": 15000,
                                                  "REWARD_ITEM": 0,
                                                  "REWARD_COUNT": 0
                                                },
                                                "next": {
                                                  "block": {
                                                    "type": "npc_quest_reward",
                                                    "fields": {
                                                      "SUCCESS": "Survey done! +10 reputation.",
                                                      "CREDITS": 0,
                                                      "ITEM": 0,
                                                      "COUNT": 0,
                                                      "NPC_ID": "trading_guild",
                                                      "REP_DELTA": 10,
                                                      "FLAG_NAME": "ore_survey_done",
                                                      "FLAG_VALUE": "true",
                                                      "QUEST_ID": "ore_survey",
                                                      "OPERATION_ID": "loyalty_reward"
                                                    },
                                                    "next": {
                                                      "block": {
                                                        "type": "npc_set_conv_state",
                                                        "fields": {
                                                          "STATE": "none"
                                                        }
                                                      }
                                                    }
                                                  }
                                                }
                                              }
                                            },
                                            "ELSE": {
                                              "block": {
                                                "type": "npc_check_custom_condition",
                                                "fields": {
                                                  "EXPR": "dialogObject:getEntity() ~= nil and dialogObject:getEntity():getCurrentSector() ~= nil and dialogObject:getEntity():getCurrentSector().x == 1 and dialogObject:getEntity():getCurrentSector().y == 2 and dialogObject:getEntity():getCurrentSector().z == 4"
                                                },
                                                "inputs": {
                                                  "THEN": {
                                                    "block": {
                                                      "type": "npc_check_inventory",
                                                      "fields": {
                                                        "ITEM_TYPE": 488,
                                                        "COUNT": 1
                                                      },
                                                      "inputs": {
                                                        "THEN": {
                                                          "block": {
                                                            "type": "npc_quest_set_step",
                                                            "fields": {
                                                              "QUEST_ID": "ore_survey",
                                                              "STEP": 2
                                                            },
                                                            "next": {
                                                              "block": {
                                                                "type": "npc_say",
                                                                "fields": {
                                                                  "TEXT": "Sample report recorded. Contact the guild hub again to collect your reward. Your sample was not taken.",
                                                                  "MS": 2000
                                                                }
                                                              }
                                                            }
                                                          }
                                                        },
                                                        "ELSE": {
                                                          "block": {
                                                            "type": "npc_say",
                                                            "fields": {
                                                              "TEXT": "Carry at least one Threns Ore sample (block 488) before reporting.",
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
                                                        "TEXT": "Report from sector (1, 2, 4). These are sector coordinates.",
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
                                      "ALREADY_COMPLETE": {
                                        "block": {
                                          "type": "npc_say",
                                          "fields": {
                                            "TEXT": "You've already completed the ore survey!",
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
                                    "LABEL": "Access the Commander's vault."
                                  },
                                  "inputs": {
                                    "ACTIONS": {
                                      "block": {
                                        "type": "npc_if_condition",
                                        "inputs": {
                                          "COND": {
                                            "block": {
                                              "type": "npc_cond_and",
                                              "inputs": {
                                                "A": {
                                                  "block": {
                                                    "type": "npc_cond_rep",
                                                    "fields": {
                                                      "NPC_ID": "trading_guild",
                                                      "OP": ">=",
                                                      "VALUE": 200
                                                    }
                                                  }
                                                },
                                                "B": {
                                                  "block": {
                                                    "type": "npc_cond_flag_db",
                                                    "fields": {
                                                      "FLAG_NAME": "ore_survey_done",
                                                      "VALUE": "true"
                                                    }
                                                  }
                                                }
                                              }
                                            }
                                          },
                                          "THEN": {
                                            "block": {
                                              "type": "npc_say_menu",
                                              "fields": {
                                                "TEXT": "The vault is open to you, Commander.",
                                                "MS": 2000
                                              },
                                              "inputs": {
                                                "CHOICES": {
                                                  "block": {
                                                    "type": "npc_choice",
                                                    "fields": {
                                                      "LABEL": "Buy Meta Blueprint (1 000 000 cr)"
                                                    },
                                                    "inputs": {
                                                      "ACTIONS": {
                                                        "block": {
                                                          "type": "npc_confirm",
                                                          "fields": {
                                                            "TEXT": "Purchase a Meta Blueprint for 1 000 000 credits?",
                                                            "MS": 2500,
                                                            "YES_LABEL": "Yes, purchase.",
                                                            "NO_LABEL": "No, cancel."
                                                          },
                                                          "inputs": {
                                                            "YES": {
                                                              "block": {
                                                                "type": "npc_give_meta_item",
                                                                "fields": {
                                                                  "META_TYPE": "BLUEPRINT",
                                                                  "SUB_TYPE": 0,
                                                                  "COST": 1000000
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
                                                          "LABEL": "Close vault."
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
                                                "TEXT": "The vault requires 200 reputation AND the ore survey completion.",
                                                "MS": 2500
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
                                        "LABEL": "What's happening in the sector?"
                                      },
                                      "inputs": {
                                        "ACTIONS": {
                                          "block": {
                                            "type": "npc_get_world",
                                            "fields": {
                                              "KEY": "sector_event",
                                              "DEFAULT": "peace",
                                              "TEXT": "Current sector status: %s"
                                            },
                                            "next": {
                                              "block": {
                                                "type": "npc_check_world",
                                                "fields": {
                                                  "KEY": "sector_event",
                                                  "OP": "== text",
                                                  "VALUE": "siege"
                                                },
                                                "inputs": {
                                                  "THEN": {
                                                    "block": {
                                                      "type": "npc_send_message",
                                                      "fields": {
                                                        "TYPE": "warn",
                                                        "TEXT": "WARNING: Sector under siege! All ships dock immediately."
                                                      }
                                                    }
                                                  },
                                                  "ELSE": {
                                                    "block": {
                                                      "type": "npc_say",
                                                      "fields": {
                                                        "TEXT": "The sector is calm. No hostilities reported.",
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
                                            "LABEL": "Show my detailed stats."
                                          },
                                          "inputs": {
                                            "ACTIONS": {
                                              "block": {
                                                "type": "npc_get_info",
                                                "fields": {
                                                  "INFO_TYPE": "credits",
                                                  "TEXT": "Credits: %s"
                                                },
                                                "next": {
                                                  "block": {
                                                    "type": "npc_get_rep",
                                                    "fields": {
                                                      "NPC_ID": "trading_guild",
                                                      "TEXT": "Guild reputation: %s"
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
                                                "LABEL": "I'm done for now."
                                              }
                                            }
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              }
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
          "CHOICES_ELSE": {
            "block": {
              "type": "npc_choice",
              "fields": {
                "LABEL": "How do I join the guild?"
              },
              "inputs": {
                "ACTIONS": {
                  "block": {
                    "type": "npc_say",
                    "fields": {
                      "TEXT": "Earn 50 reputation by completing public missions for guild members.",
                      "MS": 2000
                    }
                  }
                }
              },
              "next": {
                "block": {
                  "type": "npc_choice",
                  "fields": {
                    "LABEL": "What's my reputation?"
                  },
                  "inputs": {
                    "ACTIONS": {
                      "block": {
                        "type": "npc_get_rep",
                        "fields": {
                          "NPC_ID": "trading_guild",
                          "TEXT": "Your guild reputation: %s points."
                        }
                      }
                    }
                  },
                  "next": {
                    "block": {
                      "type": "npc_goback",
                      "fields": {
                        "LABEL": "I'll come back stronger."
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
      },
      {
        "type": "npc_stock_init",
        "fields": {
          "SHOP_ID": "guild_shop",
          "ITEM_TYPE": 424,
          "QTY": 5
        },
        "x": 950,
        "y": 30
      }
    ]
  }
};
