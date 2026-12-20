Fixed: a run that broke off (the database or Redis was down at the wrong moment, or a runner stopped) no longer keeps its bot from running:
within about two hours it goes on, or ends and tells its user.
